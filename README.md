# Bookmarkable

A private web library for saving links, reading extracted articles, and finding
them again.

## Run locally

Install [mise](https://mise.jdx.dev/) and
[Apple's container runtime](https://github.com/apple/container/releases).
Homebrew can also install the full runtime with `brew install container`. Run
`container system start` once to set it up. If it needs a Linux kernel, run
`container system kernel set --recommended`.

- `mise trust` enables this checkout's local tasks and development
  configuration.
- `mise run dev` installs locked dependencies through Deno, starts Postgres on
  `127.0.0.1:55432`, applies migrations, and serves the app on localhost.
- Stop the web app with Ctrl-C. `mise run down` stops Postgres and preserves the
  local database. `mise run reset` recreates the development database and
  deletes saved development bookmarks.
- `mise run check` runs formatting, lint, and type checks.
- `mise run test` runs article extraction and address validation tests.
- `mise run build` builds the standalone server, which can run under Deno.

Open the app, expand **Browser bookmarklet**, and drag **Save to Bookmarkable**
to the browser's bookmarks bar. Click it while viewing a public page, or paste a
link directly into the app. The app saves the bookmark immediately and prepares
the reader in the background.

New articles open in **Original layout**, which keeps the publisher's layout and
loads stylesheets, images, and fonts from their original sources in a sandboxed
frame. **Reader view** opens the extracted article. Older bookmarks can use
**Capture original layout** to fetch the page again.

## Database and runtime

To use an existing development database, set `DATABASE_URL` before running
`mise run dev`. The task will use that database for migrations and skip starting
the container. `mise run down` and `mise run reset` act on the project's local
container and volume.

If Postgres is ready inside the container but the published port resets
connections, check **System Settings → Privacy & Security → Local Network** for
`container-runtime-linux`. Apple documents this symptom in its
[port-forwarding issue](https://github.com/apple/container/issues/2029).

Review and commit `deno.lock` with dependency changes. Deno applies its
publication-age policy at resolution and disables npm lifecycle scripts by
default.

The dev task preloads the article parser so Deno resolves its npm modules before
Vite loads server-side routes dynamically. The production build uses its normal
imports.

Development, builds, and checks use the named Deno permission set in
`deno.json`. Vite needs checkout writes for temporary config files and native
modules from `node_modules`. The type checker also reads parent directories to
resolve modules. Network access is enabled for the dev server and article
capture. The standalone production server has read access to its build and
dependencies, with no write, subprocess, or native-addon permissions.

The initial app is intended for local, single-user use. The server tasks bind to
loopback. Before hosting it, put it behind authenticated access and configure
the production database, TLS, and backups.

Instrument Sans and Instrument Serif are bundled as static WOFF2 assets with
their SIL Open Font Licenses in `static/fonts/`.
