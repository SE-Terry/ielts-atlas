-- Serialize sign-in against concurrent account suspension on the same identity.
create function atlas_session_active() returns trigger language plpgsql as $$
begin
  perform 1 from "user" where id=new."userId" and status='active' for share;
  if not found then
    raise exception 'Inactive account' using errcode='23514';
  end if;
  return new;
end $$;
create trigger atlas_check_session before insert or update of "userId" on session
  for each row execute function atlas_session_active();

-- The API supplies friendly errors. This also guards concurrent owner changes.
create function atlas_account_transition() returns trigger language plpgsql as $$
begin
  if old.role='owner' and old.status='active' and
    (tg_op='DELETE' or new.role<>'owner' or new.status<>'active') then
    perform pg_advisory_xact_lock(61071);
    perform 1 from "user" where role='owner' and status='active' and id<>old.id;
    if not found then
      raise exception 'Last active owner' using errcode='23514';
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  if new.status<>'active' or new.status<>old.status or new.role<>old.role then
    delete from session where "userId"=old.id;
  end if;
  return new;
end $$;
create trigger atlas_revoke_sessions before update of status,role or delete on "user"
  for each row execute function atlas_account_transition();
