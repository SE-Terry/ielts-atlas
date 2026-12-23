# Phase 6D: user management

Accounts are family members using one shared library. There are no households, payments, subscriptions or per-book permissions: every active account sees everything that is published.

## Roles and statuses

| Field | Values | Effect |
|---|---|---|
| `role` | `learner` (default), `owner` | Owners can also sign in to the Admin Portal. Learners never can. |
| `status` | `active` (default), `disabled`, `archived` | Only `active` accounts can sign in to either app. Disabling or archiving ends every session at once. |

Study history (practices, submissions, assessments, recordings, word cards, reviews, bookmarks, Workbooks, notes) is kept while an account is disabled or archived, and returns when access is restored.

## Operations (all audited)

| Screen action | API | Rules |
|---|---|---|
| New learner | `POST /users` | A unique email. Either the owner sets a password (10 to 128 characters) or a random temporary one is shown **once**. Accounts can be created disabled. Optional module, target band and exam date. |
| Edit | `PATCH /users/:id` | Name, email, role and preferences. Changing the email or role ends the account's sessions. |
| Disable, archive, restore | `POST /users/:id/status` | Ends sessions. The last active owner cannot be disabled, and owners cannot disable themselves. |
| Reset password | `POST /users/:id/password` | A random temporary password (shown once) or one the owner chooses. Ends sessions. |
| Sign out everywhere | `POST /users/:id/sessions/revoke` | Ends that account's learner and admin sessions (your own current session is kept). |
| Delete permanently | `DELETE /users/:id` | Only for a disabled or archived non-owner, with the email typed back and `acknowledgeHistory`. Removes the account and its history. |

## Safeguards

- **Last owner.** Demoting, disabling, archiving or deleting the last active owner is refused. Owners cannot demote or disable themselves.
- **No self-promotion.** The learner auth API does not expose `role` or `status`. Admin schemas reject unknown fields.
- **Passwords.** Stored only as Better Auth hashes in `account.password`. Temporary passwords never reach logs or the audit.
- **AI access.** Every active learner has it, a new account at once. The page shows it; the switches for the whole server live in `.env.ai`.
- **Bootstrap.** `pnpm admin:owner <email>` promotes one existing account once and refuses when an active owner exists. There are no default administrator credentials.
