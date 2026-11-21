# Invite-only accounts

**Status — Implemented for the private beta**

Bookmarkable uses discoverable WebAuthn passkeys and expiring invitations. It
uses the pinned SimpleWebAuthn server and browser packages to perform the
WebAuthn ceremony. The app owns the small Postgres-backed invitation and session
flows so invitation redemption, credential storage, and account creation or
owner enrollment commit in one transaction. No mail or external identity service
is required.

- A one-time, expiring setup invite is bound to the existing library owner. The
  ownership migration assigns existing data to that account and gives it the
  admin role. An unclaimed owner account has no production sign-in credential.
- Admins can create, revoke, and copy expiring invite links and enable or
  disable members. Disabling an account revokes sessions. Member invites are
  bearer credentials shared out of band and grant a new member account.
- Invite and session tokens are stored as hashes. The passkey challenge is
  short-lived and single-use. Require user verification on enrollment and
  sign-in. Additional passkeys require a recent authenticated session.
- New sessions expire 365 days after sign-in. The Account page lists active
  sessions and can end any other session or all other sessions. Admins can end
  all sessions for one account or everyone, including themselves. Existing
  sessions keep their original expiration dates.
- Passkeys are scoped to the canonical site hostname. Use a second device or
  security key for recovery. There is no self-service recovery if every passkey
  is lost. Add a backup passkey before creating member invitations.
- The local server can select the owner or a demo reader by environment setting.
  Vite restricts that mode to a loopback bind. Production startup rejects the
  development shortcut.

User-facing queries run under the non-login `bookmarkable_library` role and set
the account ID locally to the transaction. A missing account ID provides no
library access. RLS covers bookmarks, article versions, notes and passages,
reading positions, saved searches, jobs, and queue controls. Jobs use a foreign
key that ties their owner to the bookmark. Workers and maintenance use the
runtime pool's original role. The current runtime expects to connect as the
dedicated database owner used for migrations, or a login with equivalent access
to app tables and the library role. It needs a direct or session-mode Postgres
connection for the live stream. Keep the database network private.

Routes that accept bookmark IDs must remain under the signed-in account's
library context. Administrator checks grant account management actions only.
Live events carry an owner ID internally and only a refresh signal to the
matching browser streams. A new request checks session validity.

The ownership migrations intentionally refuse rollback to a shared library.
Restore a pre-migration backup if the deployment must be rolled back. Test a
real-device passkey and the backup-device flow on the production HTTPS hostname
before inviting users.
