#!/usr/bin/env bash
# Row count and content digest of every table, for before/after comparisons in a rehearsal.
#   scripts/db-digest.sh <container> <user> <database> > snapshot.tsv      (read-only)
set -euo pipefail
q() { docker exec -i "$1" psql -XAtq -v ON_ERROR_STOP=1 -U "$2" -d "$3"; }
q "$@" <<<"select format('select %L||E''\t''||count(*)||E''\t''||coalesce(md5(string_agg(h,'''' order by h)),''-'') from (select md5(t::text) h from %I.%I t) x;', tablename, schemaname, tablename) from pg_tables where schemaname='public' order by 1" |
  { echo "begin read only;"; cat; echo "commit;"; } | q "$@"
