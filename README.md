# Bookmarkable

A private web library for saving links, reading extracted articles, and finding
them again. The library links to **How this works** and **How this compares**
for readers who want to understand what is saved and how other tools approach
the same job.

- [Reading and saving articles](#reading-and-saving-articles)
- [PostgreSQL schema diagrams](docs/database-schema.md)
- [Invite-only deployment](#invite-only-deployment)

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
edit tags on several bookmarks from the current page. **Tags** lists the
library's tags and lets you remove a tag from all bookmarks.

## Reading and saving articles

**Read later** shows estimated reading time and offers an **Oldest first** sort.
Open an unread article from that queue to use **Read & next**, or use **Mark
read** to remove it from the queue. **Mark unread** puts an active bookmark back
in the queue. The back arrow returns you to the list you came from.

New articles open in **Original layout**, which keeps the publisher's article
styling and loads its stylesheets, images, and fonts in a sandboxed frame.
Bookmarkable hides the publisher's site menu and footer. **Reader view** opens
the extracted article. Choose a layout, publisher asset mode, or tracker
filtering from the layout dropdown in the reader toolbar. Switching layouts
saves your preference for that browser. On small screens the dropdown uses an
icon. Both layouts have **Open original** and **Keyboard shortcuts** under
**Article options**. On a keyboard, press **?** to open the shortcuts guide.

Reopening an article restores its position for that saved version and layout.
Use **Previous** and **Next** to browse in the originating list's order and keep
each article's read status. In **Read later**, **Read & next** marks the current
article read before moving on. Press **N** or **P** to browse, **R** to read and
advance, **L** to switch layouts, **H** for Passages, and **A** for Article
options. In Original layout, focus the reader toolbar to use the shortcuts.

**Continue reading** opens the most recent unfinished article. Use **Show
reading progress** in **Article options** to control the toolbar's progress
display. Turn on **Mark read at the end** there to mark the current version read
when you scroll to the bottom in **Reader view**. Both preferences are stored
per browser. Automatic marking starts off.

Select text in **Reader view** and choose **Highlight selection**. Highlights
stay attached to the selected article version. Open **Passages** to jump to a
highlight, find quotes saved with the bookmarklet, and edit passage notes.

**Refresh article** checks the source again. A changed article gets a new
version and the existing captures remain available in **Version**. **Compare
versions** shows added and removed text. Publisher assets stay live, so
historical layout can change as those assets change.

In **Article options**, expand **Article information** to see the selected
version's byline, publisher, publication dates, and other details when
available. Refresh an older article to collect publisher metadata.

Member accounts can retain up to 256 MiB of saved article versions. If a capture
reaches the limit, the link and existing versions stay available. To make room,
open an older version and delete it in **Article options**, or empty Trash.
Export your library first if you want to keep those copies.

**Download Reader HTML** in the same menu saves the selected version in a
standalone reading layout with the source, byline, capture date, and available
images. Use **Download original layout** to save available publisher styles.
Both files embed raster images within a download budget.

## Manage your library

**Filter known trackers** in the reader privacy menu is on by default and works
with Proxied and Direct. Bookmarkable checks asset hosts and redirects when it
fetches resources itself. In Direct mode it removes listed image, stylesheet,
and inline CSS references. In Original layout, the browser can only load each
type of asset from hosts identified in the saved page. This can hide assets a
stylesheet discovers later. Direct Reader filters the image references it
renders. Publisher JavaScript stays disabled in saved Original views. Opening
the publisher's site in a new tab uses that browser's settings.

Server fetches use a separate threat list for known malware and phishing
domains, including document requests and redirects. If a capture is blocked, the
bookmark stays in the library and **Library health** shows the blocked hostname.

**Archive** removes a bookmark from the library and Read later. Search results
still show it with an **Archived** label. **Move to Trash** keeps a recoverable
copy for 24 hours. The app removes expired entries while running and on startup.
**Empty trash** immediately deletes the trash and its saved versions.

**Library health** groups failed captures by recorded outcome and suggests
duplicates that differ only in common tracking parameters. Each failure includes
the recorded reason. Retry or move individual bookmarks to Trash, retry all
timed-out captures, or move all gone bookmarks to Trash together.

**Export library** shows an estimated download size before you download the
versioned JSON file. It includes bookmarks, tags, notes, reading state and
progress, saved searches, saved article HTML and metadata, and passages.
Archived bookmarks and items still in Trash are included. Publisher assets are
referenced by URL.

**Feeds** follows RSS and Atom in a separate inbox with its own read state. Add
a feed URL or import an OPML subscription list from another feed reader. While
Bookmarkable is open in a visible tab, due feeds refresh in the background.
**Read** opens the publisher and marks the feed item read. **Save to Read
later** and **Add to Library** both capture the linked article, and only the
first adds it to your reading queue. Each feed keeps up to 500 of its most
recent items.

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
applies regardless of replica count. The worker checks every second while
capturing and backs off to five seconds when idle. Saving a link, importing,
retrying, or resuming the queue can wake it immediately.

Each app process uses a PostgreSQL connection pool of up to five connections and
one separate connection for live updates while subscribed browsers are
connected. When running multiple replicas, budget for these connections per
replica.

Each process allows up to two simultaneous library exports and three link
previews, with one of each per account. Exports have a five-minute deadline.

The container bundles HaGeZi's Multi Light and TIF Mini domain feeds with their
license. The server fetches updated copies every eight hours and keeps the last
successful copy during an outage. A source checkout without a bundled copy tries
to download both lists at startup and logs any failure. Production pauses server
downloads if no threat list is available. Lookups stay in memory, and feed
requests contain no bookmark URLs. To exempt a false positive, set
`PUBLISHER_DOMAIN_ALLOWLIST` to comma-separated exact hostnames and restart the
app. Exceptions apply to both lists.

Publisher downloads use the `Bookmarkable` crawler token and follow `robots.txt`
on each request destination, including redirects. An absent file (404 or 410)
permits downloads. Other failures to read the rules pause downloads for that
origin. A Bookmarkable-specific group takes precedence. Otherwise, a restriction
in the wildcard group or any of the `Instapaper`, `Instaparser`, `Pocket`,
`PocketParser`, `Readwise`, or `wallabag` groups blocks the download. Rules
within each group use the most specific matching path. Bookmarkable skips
article capture and preview when a page specifies `noarchive` or `nocache` for
all crawlers or for any of these reading services, including Bookmarkable. Set
`PUBLISHER_CAPTURE_DENYLIST` to comma-separated publisher hostnames and restart
the app to block downloads from those hosts and their subdomains. Publisher
opt-outs take precedence over threat and tracker exceptions. Saved URLs still
work as bookmarks.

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

See the [PostgreSQL schema diagrams](docs/database-schema.md) for table
relationships and account ownership. Live updates use PostgreSQL
`LISTEN`/`NOTIFY` and require a session connection.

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

The server tasks bind to loopback. By default, `mise run dev` with the provided
local database opens the owner library without a sign-in prompt. Use
`BOOKMARKABLE_DEV_USER=demo mise run dev` for an isolated local library, or
`BOOKMARKABLE_DEV_USER=off mise run dev` to exercise sign-out and signed-out
navigation. Invite links open on `localhost` so you can test registration from a
regular development server. A real passkey session takes precedence over the
development user. Keep your owner library open on `127.0.0.1` while testing
invites on `localhost`, or use a private browser window. An explicit
`DATABASE_URL` leaves the shortcut disabled unless you opt in.

## Invite-only deployment

Choose the final HTTPS hostname before enrolling passkeys. Configure the reverse
proxy, `DATABASE_URL`, and PostgreSQL backups. Use a dedicated app database
owner with membership in the `bookmarkable_library` role. The first ownership
migration creates that role if needed and grants membership to the migration
login. A database administrator can provision the role and grant membership
ahead of time if the migration login cannot create roles. If the runtime and
migration logins differ, the runtime also needs access to the app tables and
role as described in the account decision.

Install and build with Deno, run dbmate, then start the server with `ORIGIN` set
to the external HTTPS origin. Keep the dev-user setting off. No production
operation requires mise. Back up any existing database and stop the old app and
workers before applying the ownership migration.

Generate a private setup token with `openssl rand -hex 32` and set it as
`BOOKMARKABLE_SETUP_TOKEN` for the initial startup. Visit
`https://your-host/login#invite=<setup token>` within 24 hours. Creating a
passkey assigns the session to the existing library's owner account and consumes
the setup link. Remove the setup secret from the deployed config after
enrollment. Add a passkey on a second device or security key, then use
**Invitations** to create, copy, or revoke member invite links.

### Instance policies

The sign-in page links to public terms, privacy, and browser-storage pages. Set
`LEGAL_TERMS`, `LEGAL_PRIVACY`, and `LEGAL_COOKIES` as runtime variables with
your own UTF-8 Markdown documents encoded in standard Base64 on one line. For
example, run `base64 < privacy.md | tr -d '\r\n'` and use the output as
`LEGAL_PRIVACY`. Open `/legal` to check the pages. A missing document displays a
placeholder, including on a local development server.

### HostStack

1. Connect the Git repository and create one always-on web service from the root
   `Dockerfile`. Create a managed PostgreSQL database in the same project and
   link it to the service with the `DATABASE` alias. This injects the private
   `DATABASE_URL`. Use the direct connection for live updates. If the private
   database endpoint does not offer TLS, set `PGSSLMODE=disable` in the
   service's runtime environment so dbmate can connect. Keep database external
   access off for this setup.
2. Confirm the linked PostgreSQL login owns the database and can create roles,
   or have a database administrator provision `bookmarkable_library` and grant
   membership first. The first deploy needs this grant to enforce library
   isolation. Start with an empty database for the first deploy check.
3. Set `ORIGIN` to the canonical HTTPS URL, add the owner setup token as a
   runtime secret, and set the HTTP health check path to `/login`. Leave the
   container start command at its image default. It waits for Postgres, applies
   migrations, then launches Bookmarkable on the platform's `PORT`. For direct
   HostStack ingress, set `ADDRESS_HEADER=x-forwarded-for` and `XFF_DEPTH=1`.
   Keep the app port private. Verify the trusted proxy chain before changing the
   depth for a CDN or additional proxy.
4. Trigger a deploy in the dashboard or with `hoststack deploy trigger svc_...`.
   Confirm `/login` responds, then enroll the owner and verify capture and live
   updates before importing real data.

HostStack can start a new container while the old one is still serving. Stop the
old app and worker first when deploying a schema change that is incompatible
with the old version. A container rollback alone keeps the migrated database.

To move providers, stop writes and captures, download a fresh database backup,
and restore it into the destination Postgres before starting the app there.
Database dumps omit cluster roles. Recreate `bookmarkable_library` as a
`NOLOGIN NOSUPERUSER NOBYPASSRLS` role and grant it to the destination login
before restoring the policies and grants. Keep the same HTTPS hostname for
passkeys, and update DNS after verifying the restored app.

See [Invite-only accounts](docs/decisions/0002-invite-only-accounts.md) and the
proposed [EU hosting options](docs/decisions/0001-hosting-and-accounts.md).

Instrument Sans and Instrument Serif are bundled as static WOFF2 assets with
their SIL Open Font Licenses in `static/fonts/`. The app serves its own styles,
scripts, icons, and fonts. Bookmarkable fetches public raster thumbnails
server-side for the library and link preview. Captured articles can still load
publisher assets directly.
