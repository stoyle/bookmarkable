# Self-host Bookmarkable

Bookmarkable needs an HTTPS origin, a long-running app process, and PostgreSQL
19 or later. Use a direct or session-mode connection for live updates.
The example below runs the app and PostgreSQL on one machine. You can also run
the app with an existing database or deploy it on your own platform.

## Docker Compose quickstart

Install Docker Engine with the Compose plugin. Choose the permanent hostname
before enrolling passkeys. Point it at an HTTPS reverse proxy on the host and
proxy requests to `127.0.0.1:3000`. Let the proxy stream responses from
`/updates` without buffering. Compose keeps PostgreSQL on its internal network.

From a fresh checkout, create a `.env` file for this instance:

```sh
(
  umask 077
  set -C
  cat > .env <<EOF
ORIGIN=https://bookmarks.example.org
DATABASE_PASSWORD=$(openssl rand -hex 32)
BOOKMARKABLE_SETUP_TOKEN=$(openssl rand -hex 32)
EOF
)
```

Replace the example origin with your HTTPS URL, without a trailing slash. Start
the app and database:

```sh
BOOKMARKABLE_GIT_SHA="$(git rev-parse HEAD)" docker compose --env-file .env -f docs/compose.yaml up -d --build
```

The app waits for PostgreSQL and applies the migrations. Once `/login` responds,
open `https://your-host/login#invite=<setup token>` using the value from `.env`.
This single-use link expires after 24 hours. Enroll the owner passkey, remove
`BOOKMARKABLE_SETUP_TOKEN` from `.env`, and apply the updated configuration:

```sh
docker compose --env-file .env -f docs/compose.yaml up -d --force-recreate app
```

Register a backup passkey before inviting members. Check that you can sign in,
save a link, and see live updates before importing a library.

The production image uses a non-root distroless runtime. The Compose example
drops all Linux capabilities for the app, sets `no-new-privileges`, and makes
the app's root filesystem read-only. A writable, non-executable 32 MiB temporary
mount at `/tmp` holds the deployment timestamp. Apply these settings on managed
hosts that expose them. Use container logs for startup diagnostics.

The app writes JSON events to the container logs. Filter for `feeds.sweep` to
see hourly refresh totals, including zero-work sweeps, and `feeds.refresh` to
see manual checks and browser refresh failures. The `downloads` and `cacheHits`
counters distinguish publisher requests from reused snapshots. Unexpected
request failures appear as `request.error` with the route pattern, error type,
and available code locations.

## Using your own runtime or database

| Setting                    | Value                                                                                                                       |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `ORIGIN`                   | The canonical public HTTPS origin. Passkeys are tied to its hostname.                                                       |
| `DATABASE_URL`             | A private connection string for a dedicated PostgreSQL database. Use TLS as required by your database and network.          |
| `MCP_ENABLED`              | Set to `true` to let users connect compatible assistants via [dynamic registration](mcp.md). Off by default.                |
| `MCP_CLIENTS`              | Optional fixed client IDs and callback URLs. Leave both this and `MCP_ENABLED` unset to disable assistant access.           |
| `MCP_PRIVATE_DOMAINS`      | Optional comma-separated company hostnames for [private link review](mcp.md#review-private-project-links).                  |
| `BOOKMARKABLE_SETUP_TOKEN` | A 64-character lowercase hex secret for initial owner enrollment. Remove it after use.                                      |
| `HOST`, `PORT`             | The app’s bind address and port. The container defaults to `0.0.0.0:3000`. Keep the port private behind your HTTPS ingress. |
| `BOOKMARKABLE_GIT_SHA`     | The app commit SHA. Pass it as a Docker build argument, or set it at runtime for a standalone build.                        |
| `BOOKMARKABLE_DEPLOYED_AT` | Optional deployment timestamp in ISO 8601 with a time zone. The container defaults to its first startup after migrations.   |

The migration login needs to own the app database and create the restricted
`bookmarkable_library` role or have that role provisioned and granted by the
database administrator. The runtime login must be able to assume it. If you run
without the container, use Node.js 26 and the pnpm version pinned in
`package.json`. Run `pnpm install --frozen-lockfile --ignore-scripts`,
`pnpm run build`, `pnpm run bundle-domains`, `pnpm run migrate` with dbmate
available, and `pnpm run start`. Bundle the lists after each build. Startup
reads them from disk and pauses publisher downloads if the threat list is
missing or invalid.

In production, the menu shows the deployment timestamp in the reader’s local
time and the app revision when they are available. Set
`BOOKMARKABLE_DEPLOYED_AT` from your release pipeline to keep the timestamp
consistent across restarts and replicas. The Compose example clears its
temporary mount when the container stops, so the default timestamp is
recalculated at the next start.

Use `/login` for the readiness check. Configure `ADDRESS_HEADER` and `XFF_DEPTH`
only for a trusted proxy chain that controls the client-address header. Verify
that rate limiting sees distinct client networks and that clients cannot spoof
the selected address. See the
[instance policy settings](../README.md#instance-policies) for publishing your
own service policies.

Keep the origin private and use ingress rate limits for `POST /auth` and
`POST /contact`. The application has per-process rate and concurrency limits for
these routes, and PostgreSQL enforces a per-address limit across replicas.
Ingress limits can also bound traffic before the app receives request bodies.

## Publisher requests and removals

Publish your instance’s terms and explain how you handle copyright reports. Use
the [instance policy settings](../README.md#instance-policies) to configure
`LEGAL_TERMS`, `LEGAL_PRIVACY`, and `LEGAL_COOKIES`. Check the published pages
at `/legal`. If your instance is behind a private network, provide a public
contact address that publishers can reach.

The `/contact` form accepts reports without signing in. Review them in **Contact
inbox** at `/admin/inbox`. Ask for the affected URLs and clarify whether the
request concerns future downloads, existing copies, or both. Handle reports
according to your published policies and applicable law. Avoid disclosing
anyone’s private reading history.

- **Future downloads.** Publishers can set
  [crawler and archive rules](../README.md#for-publishers). To block server
  downloads on your instance, set `PUBLISHER_CAPTURE_DENYLIST` to
  comma-separated hostnames, such as `example.org,news.example.net`. Each entry
  covers its subdomains and takes precedence over allowlist exceptions. Restart
  every app replica with the new setting. Existing bookmarks still work as
  links.
- **Private copies.** In **Admin → Private copies**, review a full article URL
  or a domain. A URL matches the scheme, host, port, path and query, ignoring
  fragments. A domain includes subdomains. Review the count before confirming. A
  match on the saved URL or a recorded redirect destination clears all versions
  of that bookmark, including saved feed text and Trash, and cancels pending
  copies. A match only on the subscription URL or its redirect destination
  clears the saved feed item while keeping the linked article. Links, tags,
  notes and quoted passages stay in each library.
- **Future private copies.** Check **Block future private copies for everyone**
  when confirming, even if there are no copies yet. This rule takes effect
  across workers sharing the database. It allows bookmarks and live reading. Use
  **Blocked addresses** to remove a rule. This does not restore deleted versions
  or override other restrictions.
- **Other storage.** Review the active feed inbox, exports and backups separately.
  Account for previously downloaded files and backup restores in your removal
  process.

With the Compose example, add the settings you use under
`services.app.environment` in `docs/compose.yaml`:

```yaml
PUBLISHER_CAPTURE_DENYLIST: ${PUBLISHER_CAPTURE_DENYLIST:-}
LEGAL_TERMS: ${LEGAL_TERMS:-}
LEGAL_PRIVACY: ${LEGAL_PRIVACY:-}
LEGAL_COOKIES: ${LEGAL_COOKIES:-}
```

Set their values in `.env`, then recreate the app container:

```sh
docker compose --env-file .env -f docs/compose.yaml up -d --force-recreate app
```

## Backups and upgrades

Keep regular PostgreSQL backups in protected storage outside the app host and
test restoring one to a separate database. For the Compose example:

```sh
umask 077
docker compose --env-file .env -f docs/compose.yaml exec -T db \
  pg_dump -U bookmarkable --format=custom bookmarkable > ../bookmarkable.dump
```

Compose uses PostgreSQL 19. **Upgrade older databases before deploying this
release.** Check the server with `SHOW server_version;`. Changing the image tag
alone cannot upgrade an existing data volume. Follow the
[PostgreSQL upgrade procedure](https://www.postgresql.org/docs/current/upgrading.html)
or use your database provider’s upgrade service.

For a dump and restore, confirm the destination has the restricted
`bookmarkable_library` role (`NOLOGIN NOSUPERUSER NOBYPASSRLS`) **before**
restoring. A single-database `pg_dump` omits cluster roles. The app login
must be allowed to assume this role, and the restore must preserve the grants
and row-level security policies. Test this on a separate cluster before
upgrading a live database.

Before upgrading, back up the database and stop the old app before applying
incompatible migrations. Rolling back the image keeps any database changes. Before
admitting traffic to a restored instance,
reconcile deleted and suspended accounts and removed passkeys. Invalidate
restored sessions, unused invites, and passkey challenges. Keep the same public
hostname so existing passkeys can still be used.
