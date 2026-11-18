# EU hosting and sign-in

**Status — Proposed, pending owner review**\
**Research snapshot — 18 November 2026**

Bookmarkable starts with one private library and may eventually become a public
service or an open-source project. The first deployment should keep operating
costs low, run in the EU, and give us room to scale. Keep the app portable with
SvelteKit, Deno, Postgres, dbmate, and a `DATABASE_URL` connection. Public
registration and pricing are future product decisions.

## Hosting options

### Hetzner Cloud in Germany

**Recommended for the first private deployment.** Run Bookmarkable and Postgres
on one CX23 VM with 4 GB RAM in Falkenstein or Nuremberg. The research estimate
is **€5.99/month with IPv4**, or **about €7.09/month with VM backups**, before
VAT, domain registration, and separately stored database backups. Hetzner
documents an ISO/IEC 27001:2022-certified information security management system
and EU residency for backups of EU products. Check availability and the current
quote before ordering. [VM specifications][hetzner-vm] ·
[Price list][hetzner-price] · [IPv4][hetzner-ip] ·
[Backup pricing][hetzner-backups] ·
[Security and data protection][hetzner-security]

The operator handles OS and Postgres updates and restores. Budget for a separate
encrypted Postgres backup in the EU and test restoring it. Resize the VM first
if more headroom is needed, then move Postgres and the capture worker to
separate services when workload or operational needs justify it.

### Scaleway in Paris

**Alternative for managed Postgres from day one.** A DEV1-S app VM and a
single-node DB-DEV-S Postgres instance with public IPv4 for the app come to
**about €21/month before storage and VAT**, based on 730 hours per month.
Scaleway provides automated database backups and supports private networking
between the VM and database. Its one-node price is the starting point, with high
availability available as a separate configuration. [VM pricing][scw-vm] ·
[IPv4 pricing][scw-ip] · [Database pricing][scw-price] ·
[Managed Postgres][scw-pg] · [Security and compliance][scw-security]

The app currently runs its capture worker inside the web process and keeps a
session connection to Postgres for `LISTEN`/`NOTIFY` to drive server-sent
events. Keep a long-running web process and a direct or session-mode database
connection for live updates. Account for these when evaluating scale-to-zero
plans or transaction-mode poolers. [Example pooling limitations][neon-pool]

## Original sign-in proposal

The sign-in recommendations below were superseded by
[invite-only passkey accounts](0002-invite-only-accounts.md).

**Google first.** Use a server-side OpenID Connect flow with separate
development and production credentials. Google allows an HTTP loopback callback,
so register the exact callback on either `http://127.0.0.1:5173` or
`http://localhost:5173` and use that hostname consistently for local testing.
Use HTTPS for production. [Google OpenID Connect][google-oidc] ·
[Google redirect rules][google-redirects]

**Apple when we need a second provider.** Apple web sign-in requires a Services
ID associated with an Apple app identifier, a private key, and a registered
HTTPS domain for the callback. Apple's Developer Program is listed at
**US$99/year**. Use a dedicated HTTPS staging subdomain for end-to-end testing.
Apple's web flow rejects localhost and IP-address callbacks.
[Apple web setup][apple-setup] · [Apple callback requirements][apple-redirects]
· [Apple Developer Program][apple-price]

**Library candidate — Better Auth.** It documents a SvelteKit 3 integration,
Postgres support, and both providers. Verify the integration under the project's
Deno permissions before choosing it. Use a Bookmarkable user ID for ownership
and associate it with stable provider account identifiers. Link a second
provider from an authenticated session so email alone does not determine account
ownership. [SvelteKit integration][better-auth-sveltekit] ·
[Database support][better-auth-db] · [Providers][better-auth-providers]

## Before the first public-facing deployment

1. Implement authenticated access for an invite-only first release. Assign
   existing bookmarks to the first owner. Scope URL deduplication so the same
   URL can belong to two independent libraries.
2. Enforce ownership in server-side queries and actions for bookmarks, tags,
   search, versions, original-layout HTML, and Trash. Require a session for
   bookmarklet capture, link preview, and live updates. Scope live notifications
   so an account only receives updates for its own library.
3. Verify with two accounts that each library is private, including direct
   reader URLs, searches, mutations, and live updates. Verify that the
   bookmarklet can resume a save after sign-in.
4. Configure TLS, database access, and backups. Confirm restoration and verify
   live updates and article capture on the deployed stack.

## Questions to settle

- Is the lower monthly bill worth running Postgres ourselves, or do managed
  updates and backups justify Scaleway from day one?
- Does the EU requirement cover only app infrastructure and stored bookmark
  data, or also identity-provider processing? Google and Apple each participate
  in authenticating their users.
- Is Google sufficient for the private beta, or is Apple sign-in needed for its
  first users?

[hetzner-vm]: https://www.hetzner.com/cloud/cost-optimized/
[hetzner-price]: https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/
[hetzner-ip]: https://docs.hetzner.com/cloud/servers/primary-ips/overview/
[hetzner-backups]: https://docs.hetzner.com/cloud/billing/faq/
[hetzner-security]: https://docs.hetzner.com/general/security-and-identify/technical-and-organizational-measures/
[scw-vm]: https://www.scaleway.com/en/pricing/virtual-instances/
[scw-ip]: https://www.scaleway.com/en/docs/instances/faq/
[scw-price]: https://www.scaleway.com/en/pricing/managed-databases/
[scw-pg]: https://www.scaleway.com/en/managed-postgresql-mysql/
[scw-security]: https://www.scaleway.com/en/security-and-compliance/
[neon-pool]: https://neon.com/docs/connect/connection-pooling
[google-oidc]: https://developers.google.com/identity/openid-connect/openid-connect
[google-redirects]: https://developers.google.com/identity/protocols/oauth2/web-server#uri-validation
[apple-setup]: https://developer.apple.com/help/account/capabilities/configure-sign-in-with-apple-for-the-web
[apple-redirects]: https://developer.apple.com/documentation/signinwithapplerestapi/request-an-authorization-to-the-sign-in-with-apple-server.?changes=_6%2C_6
[apple-price]: https://developer.apple.com/programs/
[better-auth-sveltekit]: https://better-auth.com/docs/integrations/svelte-kit
[better-auth-db]: https://better-auth.com/docs/concepts/database
[better-auth-providers]: https://better-auth.com/docs/basic-usage
