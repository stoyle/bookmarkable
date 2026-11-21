# Hosting and account design

Bookmarkable targets a long-running process and PostgreSQL on infrastructure
chosen by the operator. Live updates use PostgreSQL `LISTEN`/`NOTIFY` and need a
direct or session-mode connection. Article capture currently runs inside the app
process. Start with one app and database, and split services when the workload
or operational needs justify it.

The original sign-in proposal considered a hosted identity provider. The
[invite-only account design](0002-invite-only-accounts.md) superseded it by
using passkeys and a local account ID to scope ownership. Account data and
library data live in the instance's PostgreSQL database.

See [Self-hosting](../self-hosting.md) for a deployment example and restore
considerations.
