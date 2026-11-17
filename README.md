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

## Database and runtime

Use a standard Postgres URL in `DATABASE_URL`. The development setting in
`mise.toml` is for this checkout's local container. To use an existing
development database, run `deno task migrate` followed by `deno task dev` with
its URL in the environment. Review and commit `deno.lock` with dependency
changes. Deno applies its publication-age policy at resolution and does not run
npm lifecycle scripts by default.

The initial app is intended for local, single-user use. The server tasks bind to
loopback. Before hosting it, put it behind authenticated access and configure
the production database, TLS, and backups.

Instrument Sans and Instrument Serif are bundled as static WOFF2 assets with
their SIL Open Font Licenses in `static/fonts/`.
