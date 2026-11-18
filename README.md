# Bookmarkable

A private web library for saving links, reading extracted articles, and finding
them again. The library links to **How this works** and **How this compares**
for readers who want to understand what is saved and how other tools approach
the same job.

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
- Vite reloads source changes in the browser. Changes under `migrations/` apply
  pending migrations and reload the browser. Restart `mise run dev` to pick up
  changes to its launch command, dependencies, or Deno permissions.
- `mise run check` runs formatting, lint, and type checks.
- `mise run test` runs the regression suite.
- `mise run build` builds the standalone server, which can run under Deno.

Use **Save link** to paste a URL and optionally preview it before saving. For
one-click capture, expand the sidebar, open **Browser bookmarklet**, and drag
**Save to Bookmarkable** to the browser's bookmarks bar. Click it while viewing
a public page. Select text before clicking to keep the passage with the
bookmark. Drag the new bookmarklet over again to update an older copy. The app
prepares the reader after saving.

Use **Save from iPhone** in the sidebar for a one-time Apple Shortcuts setup.
The shortcut opens a confirmation page before saving. It requires a private
Bookmarkable address your iPhone can reach. The default localhost address only
works on the development Mac.

The library updates search results as you type. Use **Filters** to narrow
results by website, tags, and reading status. Select several tags to match
bookmarks that have all of them. **Select bookmarks** lets you mark, archive, or
edit tags on several bookmarks from the current page. **Read later** shows
estimated reading time and has an **Oldest first** sort. Open an article from
that queue to use **Read & next**. Reopening an article restores its saved
position for that version and layout. **Continue reading** opens the most recent
unfinished article. The reader toolbar shows estimated minutes left and scroll
progress. Turn off **Show reading progress** under **Article options** if you
prefer. Open **Keyboard shortcuts** or press **?** for the shortcut list.
**Tags** lists the library's tags and lets you remove a tag from all bookmarks.

New articles open in **Original layout**, which keeps the publisher's article
styling and loads its stylesheets, images, and fonts in a sandboxed frame.
Bookmarkable hides the publisher's site menu and footer. **Reader view** opens
the extracted article. Switching layouts saves your preference for that browser.
The **Article options** menu keeps title, tags, notes, refresh, versions, and
bookmark management in the same place in both layouts. Turn on **Mark read at
the end** there to mark an unread article when you scroll to the bottom in the
clean Reader view. The setting is stored per browser and starts off.

Select text in **Reader view** and choose **Highlight selection**. Highlights
stay attached to the article version you selected. Open the **Passages** button
to jump to highlights, edit their notes, or remove them.

**Refresh article** checks the source again. A changed article gets a new
version and the existing captures remain available in **Version**. **Compare
versions** shows added and removed text. Publisher assets stay live, so
historical layout can change as those assets change. The library and reader
update live as saves and refreshes finish. Live updates use PostgreSQL
`LISTEN`/`NOTIFY` and require a session connection.

In **Article options**, **Download Reader HTML** saves the selected version in a
standalone reading layout with the source, byline, capture date, and available
images. Use **Download original layout** to save available publisher styles.
Both files embed raster images within a download budget.

**Archive** removes a bookmark from the library and Read later. Search results
still show it with an **Archived** label. **Move to Trash** keeps a recoverable
copy for 24 hours. The app removes expired entries while running and on startup.
**Empty trash** immediately deletes the trash and its saved versions.

**Library health** groups failed captures by recorded outcome and suggests
duplicates that differ only in common tracking parameters. Open an existing copy
or the original while reviewing. The report makes no new fetches.

**Export library** downloads versioned JSON with bookmarks, tags, notes, reading
state and progress, saved article HTML, and passages. It includes archived
bookmarks and items still in Trash. Publisher assets are referenced by URL.

**Import bookmarks** previews Pinboard JSON or XML, browser bookmark HTML, and
plain URL lists. In Pinboard, choose **Settings → Backup → JSON** to preserve
titles, notes, tags, saved dates, and the Read later flag. HTML contributes
bookmark titles and any supported metadata in the file. Links without a reading
status go straight to the library by default. An import adds new links and
leaves existing bookmarks alone. While Bookmarkable is running, it makes one
background capture attempt per imported URL. Up to four articles can be captured
at once across all running backends. Captures of the same hostname run one at a
time, with at least a minute between automatic import attempts to that hostname.
Failed or interrupted imports keep the bookmark as a link. Choose **Refresh
article** in **Article options** to try it again. **Capture queue** appears in
the library header while imported links are waiting or fetching. Open it from
**Import bookmarks** to see completed captures. Pause to let active fetches
finish and keep the remaining links queued. The pause setting survives server
restarts and applies to future imports. Opening a queued article requests its
capture as soon as a worker and its hostname are free, even while bulk capture
is paused.

The PostgreSQL `jobs` table stores typed jobs, attempt outcomes and timestamps.
Article capture uses the `article_capture` type. New imports have a batch ID,
and manual refresh creates a separate job. Multiple instances can share the same
database. Set `CAPTURE_WORKERS` per instance to a number from 0 to 4, default 4.
Use 0 to disable article capture on a web replica. The four-capture shared limit
applies regardless of replica count.

When upgrading from the old capture queue, stop the old backend processes before
applying the jobs migrations. Then start the upgraded processes against the same
database. The migrations carry over pending imports and their outcomes.

The bookmark list uses the publisher preview image when available, then looks
for a prominent image in the article. `mise run backfill:thumbnails` can fill in
thumbnails from previously saved reader copies without refetching.

## Database migrations

mise pins dbmate. Each file in `migrations/` has an up and a down section. To
adopt a database that predates dbmate, run this once against that database
before starting the app:

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/adopt-dbmate.sql
```

The script converts the old migration filenames into dbmate version records. For
the local container, get the connection URL with `./scripts/db url`.
`mise run test:migrations` checks a fresh install and legacy adoption in
disposable databases inside the local Postgres container.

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
Vite loads server-side routes dynamically.

Development, builds, and checks use the named Deno permission set in
`deno.json`. Vite needs checkout writes for temporary config files and native
modules from `node_modules`. The type checker also reads parent directories to
resolve modules. Network access is enabled for the dev server and article
capture. The standalone production server has read access to its build and
dependencies, with no write, subprocess, or native-addon permissions.

The initial app is intended for local, single-user use. The server tasks bind to
loopback. Before hosting it, put it behind authenticated access and configure
the production database, TLS, and backups. See the proposed
[EU hosting and sign-in decision](docs/decisions/0001-hosting-and-accounts.md)
for the options under review.

Instrument Sans and Instrument Serif are bundled as static WOFF2 assets with
their SIL Open Font Licenses in `static/fonts/`. The app serves its own styles,
scripts, icons, and fonts. Bookmarkable fetches public raster thumbnails
server-side for the library and link preview. Captured articles can still load
publisher assets directly.
