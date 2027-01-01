# Bookmarkable

A self-hosted bookmark manager, read-later app, and RSS and Atom reader built
with SvelteKit, Node.js, and PostgreSQL. Bookmarkable’s source code is open
under the [MIT license](LICENSE). Each instance is invite-only. Bookmarks and
reading copies are private to the account that saved them on that instance.

<p>
  <a href="docs/screenshots/library.jpg"><img src="docs/screenshots/library.jpg" width="248" alt="Library with starred bookmarks, tags and reading status"></a>
  <a href="docs/screenshots/feeds.jpg"><img src="docs/screenshots/feeds.jpg" width="248" alt="Unread feed entries with summaries and source filters"></a>
  <a href="docs/screenshots/reader.jpg"><img src="docs/screenshots/reader.jpg" width="248" alt="A saved article in the Private reader"></a>
</p>

- [How Bookmarkable works](#how-bookmarkable-works)
- [Copyright and publisher rights](#copyright-and-publisher-rights)
- [For publishers](#for-publishers)
- [Self-host Bookmarkable](docs/self-hosting.md)
- [Connect an assistant with MCP](#connect-an-assistant-with-mcp)
- [Run locally for development](#run-locally)
- [Reading and saving articles](#reading-and-saving-articles)
- [PostgreSQL schema diagrams](docs/database-schema.md)
- [Contributing](CONTRIBUTING.md) and [security reports](SECURITY.md)

## How Bookmarkable works

An account has a library and a separate feed inbox. **Read later** is a view of
active unread bookmarks. **Starred** and **Trash** also use the same bookmark
records. Saving a feed entry adds the link to your library. The bookmark stays
there even if you unsubscribe or the entry expires.

```mermaid
flowchart LR
    U[Account] --> S[Sign-in sessions]
    U --> F[Feed subscriptions]
    U --> B[Bookmarks]
    S --> G[Optional MCP grants]
    F --> I[Feed entries]
    I -. Save link .-> B
    B --> J[Capture jobs]
    B --> P[Passages and progress]
    J -. Store copy .-> V[Article versions]
    B --> V
```

Solid arrows show ownership or related records. Dotted arrows show actions. For
example, saving a URL queues metadata work. Opening the link can load the
article live. Choosing **Save private copy** stores a version in PostgreSQL.

For YouTube bookmarks, **Load YouTube player** connects your browser directly
to YouTube's privacy-enhanced player and requests captions when available.
Private mode blocks the player. The server can still fetch video metadata and
thumbnails when saving a link. Use **0** to open the reader mode menu,
**1** for Private, **2** for Proxied or **3** for Direct. Even in Proxied
mode the player connects directly to YouTube only when requested. If the
privacy-enhanced player fails, expand **Player not loading?** to try the
standard player, which may use YouTube cookies. This choice is never saved.

To find a transcript, choose **Watch on YouTube**, expand the description
below the video and look for **Show transcript**. Availability depends on
captions. Existing saved transcripts remain readable in Bookmarkable.

[Explore the data model](docs/database-schema.md) for account isolation, feed
filters, capture jobs, article versions, sign-in and MCP grants.

## Connect an assistant with MCP

Bookmarkable includes an optional [Model Context Protocol server](docs/mcp.md).
It is **off by default**. A compatible assistant can search your library, review
likely duplicates, or prepare a news digest. The assistant does the summarising.
Bookmarkable supplies the selected data and runs permitted actions.

> Summarise today’s unread stories in Europe/Oslo. Group related coverage, link
> to the originals and mark only the stories in the summary as read.

Open **Connecting AI** in the sidebar or the mobile **More** menu for
step-by-step setup, copyable settings and example prompts. For that request,
grant `feeds-read feed-status`. The assistant can read feed entries and change
their read status without access to your bookmarks or notes. For library
analysis, `read` covers statistics, search, collections and cleanup reviews.
Choose `read collections` to manage collections and move saved links. Saving,
tagging and moving links to Trash require separate permissions.

Administrators can enable user choice with `MCP_ENABLED=true`. See **AI server
setup** in the admin area. Each user approves their own connections to `/mcp`
over Streamable HTTP using OAuth with PKCE. Write permissions start unchecked
and apply to the connection. Enable per-call approval in the client if you want
to confirm each change. Content may reach the assistant provider.
[Manage permissions](docs/mcp.md#change-permissions) in **Connecting AI** or
revoke access under **Account → Connected assistants**.

See the [setup guide, permissions and examples](docs/mcp.md) and the
[tool definitions](src/lib/server/mcp.ts).

## Where to start in the code

- [Routes](src/routes) contain the library, feed reader, and article views.
- [Server modules](src/lib/server) handle fetching, extraction, and storage.
  Start with [article extraction](src/lib/server/article.ts) and the
  [publisher restriction tests](tests/publisher_opt_out_test.ts) to see how a
  page becomes a reading copy.
- [Feed queries](src/lib/server/feeds.ts) handle subscriptions, refreshes and
  reading sessions. [Library queries](src/lib/server/bookmarks.ts) power the
  reading queue, search and bulk edits.
- [Library transactions](src/lib/server/library-db.ts) set the account context
  for PostgreSQL row-level security. [Workers](src/lib/server/capture.ts)
  process queued jobs. [Live updates](src/routes/updates) notify open tabs.
- [Database migrations](migrations) and
  [schema diagrams](docs/database-schema.md) describe how the app stores each
  account’s library.

## Copyright and publisher rights

Bookmarkable is designed for personal reading. The [MIT license](LICENSE) covers
Bookmarkable’s source code. Articles, images, and feed content remain subject to
their respective rights holders’ terms. Only save, download, or share material
you have permission or another legal basis to use.

Saving a link creates a bookmark. By default, the reader loads the article live.
Choose **Save private copy** to keep a version in your account. Bookmarkable
also stores feed entries and can briefly cache live articles. There are no
public sharing links for saved articles.

Each instance has its own operator. To report a copyright concern, use
`/contact` on the instance involved. Include the original URL, the work in
question, and what you would like the operator to do. Operators can follow the
[guide to publisher requests](docs/self-hosting.md#publisher-requests-and-removals).

## Run locally

Install [mise](https://mise.jdx.dev/). You can
[supply your own PostgreSQL 19+ database](#database-and-runtime) on any platform.
For automatic database setup, install
[Podman](https://podman.io/getting-started/installation). On macOS, install it
with `brew install podman`, run `podman machine init` once, then run
`podman machine start` before starting Bookmarkable.

- `mise trust` enables this checkout's local tasks and development
  configuration.
- `mise install` installs the tool versions pinned in `mise.toml`.
- `mise run dev` installs locked dependencies through pnpm, starts Postgres on
  `127.0.0.1:55432`, applies migrations, and serves the app on localhost.
- Stop the web app with Ctrl-C. `mise run down` stops Postgres and preserves the
  local database. `mise run reset` recreates the development database and
  deletes saved development bookmarks.
- Vite reloads source changes in the browser. Changes under `migrations/` apply
  pending migrations and reload the browser. Restart `mise run dev` to pick up
  changes to its launch command, dependencies, or Node.js permissions.
- `mise run fmt` formats the project with Biome.
- `mise run check` checks Biome formatting and lint rules, then runs
  Svelte and TypeScript diagnostics.
- `mise run test` runs the regression suite offline. Run `mise run install`
  separately to populate the dependency cache on a fresh checkout.
- `mise run build` builds the standalone server, which runs on Node.js.

Use **Save link** to paste a URL and optionally preview it before saving.
**Add to Read later** starts checked. Uncheck it to save only to Library.

For one-click capture, expand the sidebar, open **Browser bookmarklet**, and drag
**Save to Bookmarkable** to the browser's bookmarks bar. Click it while viewing
a page to save it immediately. The popup stays open so you can edit the title,
tags, collection and Read later status. Choose **Save changes** to apply edits, or close the
window to keep the initial save. Existing bookmarks keep their current details
until you edit them. Select text before clicking to keep a passage with the
bookmark. Drag the bookmarklet over again to get the larger popup.

If **Save to Bookmarkable** doesn't work, drag **Save in a new tab** to the
bookmarks bar. It saves the page from a regular tab.

For an optional toolbar button, choose **Browser extension** in the sidebar or visit `/capture/extension`. The site creates an unsigned ZIP
for Chromium or Firefox with the site's address and no credentials. Unzip it
and follow the manual installation steps on that page. Firefox temporary
installs last until the browser restarts. Download a new ZIP for updates.

**Alt+Shift+S** saves the active tab's URL and title in the same editor.
**Alt+Shift+B** opens Bookmarks. Use Option instead of Alt on Mac. The
extension does not import or sync browser bookmarks. Use the bookmarklet
to include a selected passage.

Public PDF links with selectable text open in Reader and can be saved as private
text copies. Use **Open original** for the PDF layout or scanned pages. Public
plain-text and Markdown links also open in Reader and support private copies.
Markdown renders headings, lists, links, and code blocks. Files ending in `.md`
or `.markdown` also render as Markdown when served as plain text.

Use **Save from iPhone** in the sidebar for instructions to install Bookmarkable
on your Home Screen and set up an Apple Shortcut to save links from the share
sheet. The shortcut saves straight to Read later. Both workflows require a
Bookmarkable address your iPhone can reach. The default localhost address only
works on the development Mac.

**Library** remembers the **List** or **Bookmarks** layout on this device.
In Bookmarks, click a title to open the original in a new tab, or use the book
icon for Reader. **Pinned** keeps shortcuts visible across collections. Pins
are independent of stars. **Compact** shows just the site icon and title.
Choose **Full** to see domains and actions, and swipe sideways on mobile to
browse full cards. The layout is remembered on this device.
Choose **Reorder** (the six-dot button on mobile), drag the handles or use
the arrows, then choose **Save order**. Your order applies on every device.

**Recently saved** shows the six newest unpinned bookmarks across your
library. **Older bookmarks** starts open. Choose **Hide** to collapse it.
Inside a collection, older bookmarks come first, followed by any of those
six that belong there.
Pinned links appear only once. Searching or filtering shows matching bookmarks
in a single grid, including matching pins. Search still ranks by relevance.
Site icons use the same private proxy as thumbnails. In private asset mode
only the site's initial appears.

In **Library**, choose **+ Collection** to create a collection inside the
current one or at the top level. Each bookmark belongs to one collection or
**Unfiled**. Drag it onto a visible folder in Bookmarks, move it from its menu,
or use **Select bookmarks** to move several at once.

Use **Reorder** beside **Collections** to arrange folders at the current
level. Nested collections stay with their parent. The saved order also
appears in the collection menus. **Unfiled** stays at the end of the board.
Folder counts include pinned bookmarks and all subcollections, excluding
Trash. Use **Include subcollections** to see bookmarks from every level.
It starts checked when a folder has bookmarks only in subcollections.

Bookmark lists, saved feed stories and Reader show collection links beside
tags. In Reader, open **Article options** and expand **Title, collection,
tags and notes**. Pick a collection or **Unfiled**, then choose **Save details**.

Click the pencil beside a folder in Bookmarks or in the collection menu to
rename it, change its parent, pick an icon or remove it. Choose the folder
symbol to restore the default icon or the pencil in the icon grid to enter
a custom emoji.
Move nested collections out first. Removing a collection keeps its links in
Unfiled.

The library updates search results as you type. Use **Filters** to narrow
results by website, tags, and reading status. Select several tags to match
bookmarks that have all of them. Use **Select bookmarks** to change the reading
state or tags on several bookmarks from the current page. **Tags** lists the
library's tags and lets you remove a tag from all bookmarks.

## Reading and saving articles

**Read later** and **Library** show estimated reading time when available.
**Read later** also offers an **Oldest first** sort. Open an unread article from
that queue to use **Read & next**, or use **Mark read** to remove it from the
queue. **Mark unread** puts an active bookmark back in the queue. The back arrow
returns you to the list you came from.

Choose **Private**, **Proxied**, or **Direct** in the **Reader mode** menu.
Private shows the extracted article as text. Proxied and Direct show the
publisher’s layout in a sandboxed frame. Proxied loads publisher assets through
Bookmarkable, and Direct loads them from the publisher. Use the same menu to
toggle tracker filtering. Press **1**, **2**, or **3** to switch modes, or **?**
to open the shortcuts guide.

Reopening an unread article from **Read later** restores its position in the
live view or in the selected saved version and layout. Use **Previous** and
**Next** to browse in the originating list's order and keep each article's read
status. In **Read later**, **Read & next** marks the current article read before
moving on. Press **N** or **P** to browse, **R** to read and advance, **H** for
Passages, and **A** for Article options. In Original layout, focus the reader
toolbar to use the shortcuts.

**Continue reading** opens the most recent unfinished article. Use **Show
reading progress** in **Article options** to control the toolbar's progress
display. Turn on **Mark read at the end** there to mark the current version read
when you scroll to the bottom in **Reader view**. Both preferences are stored
per browser. Automatic marking starts off.

Bookmarks without a private copy load the article live. Bookmarkable fetches
preview metadata and estimates reading time in the background. It can keep the
current live article and its next and previous article in memory for up to five
minutes to speed up navigation, subject to publisher cache instructions.

Select text in **Private mode** and choose **Highlight selection** to save the
quote and its position in a live article. Open **Passages** to read saved
quotes, jump to highlights when the article matches, and edit passage notes.

In **Account → Private copies**, turn on **Save private copies automatically**
to keep new bookmarks and imports, and older articles as you open them. This is
off by default. Prefetching a neighboring article does not save it. Publisher
restrictions and account storage limits apply. The filled bookmark icon in
Library and Read later means a private copy is stored on the server. It does not
indicate a device download. Turning the setting off cancels unfinished automatic
copies and keeps completed ones. Removed copies stay removed.

**Account → Private copies → Clear private copies** removes all versions and
their reading positions and cancels pending copies, including in Trash.
Highlights stay as quoted passages with their notes. Administrators can also
[clear or block copies for a URL or domain](docs/self-hosting.md#publisher-requests-and-removals)
across accounts.

To permanently empty your library, use **Account → Danger zone → Delete all
saved articles** and type `DELETE ARTICLES`. This includes Trash, notes,
passages and shared links. Your account, settings and feeds remain.

Choose **Save private copy** in the reader toolbar to keep the full article.
Open **Private copy saved** there to refresh or remove it. Removal deletes all
saved versions and their annotations. The bookmark and its live passages remain
in the library. **Refresh private copy** checks the source again. A changed
article gets a new version and the existing captures remain available in
**Version**. **Compare versions** shows added and removed text. Publisher assets
stay live, so historical layout can change as those assets change.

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

Marking an article read removes it from Read later and keeps it in your library.
**Move to Trash** keeps a recoverable copy for 24 hours. The app removes expired
entries while running and on startup. **Empty trash** immediately deletes the
trash and its saved versions.

When a publisher marks an article or a section as restricted with
`isAccessibleForFree: false` in supported JSON-LD or HTML metadata, Bookmarkable
skips the preview, live extraction, and new private copies. The bookmark remains
available. Choose **Open original** to visit the site. This check does not
detect every paywall or remove existing copies.

When a publisher allows downloads but asks services to avoid storing a copy,
Bookmarkable can load the article live as text. On those articles, highlighting
and saving a private copy are unavailable. Offline downloads use a saved article
version.

**Library health** groups failed captures by recorded outcome and suggests
duplicates that differ only in common tracking parameters. Each failure includes
the recorded reason. Retry or move individual bookmarks to Trash, retry all
timed-out captures, or move all gone bookmarks to Trash together.

**Export library** shows an estimated download size before you download the
versioned JSON file. It includes bookmarks, collections, tags, notes, reading state and
progress, saved searches, saved article HTML and metadata, and passages. Items
still in Trash are included. Publisher assets are referenced by URL.

**Feeds** follows RSS and Atom in a separate inbox with its own read state. Add
a feed URL from **Feed options** or import an OPML subscription list from
**Import**. The inbox opens on **Unread**. The Feeds badge counts unread
items for the feed or folder and date range selected on this device. A small
dot means you’re caught up there and have unread items elsewhere. The dot
disappears when you’re caught up everywhere. You can turn both indicators
off in **Feed options**.

While Bookmarkable is open in a visible tab, due feeds refresh roughly every
15 minutes. The production server checks hourly for feeds without a successful
refresh in 24 hours. Recent feed downloads can be reused across subscriptions
to the same URL in the same server process when the publisher marks the
response as publicly cacheable. URLs with
query parameters and manual checks use separate downloads. The inbox shows the
latest check and lists individual check times and failures. Check feeds on
demand from the inbox, or open one feed to refresh it manually. Failed feeds
have a Retry button. Individual checks are at least two minutes apart. Opening
an item shows the feed text and marks it read. Choose **Load full article**,
press **F**, or pick a reader mode to fetch the publisher’s article. **Save to
Read later** and **Add to Library** both save the linked article as a bookmark.
The first also adds it to your reading queue. New saves keep the feed’s text
(up to 8,000 characters), author, date, topics and discussion link when available,
subject to storage limits and admin blocks. Choose **Feed item** in the reader to
see it even after unsubscribing. Restricted articles open on the feed text first.
**Load full article** requests a live view when allowed. **Open original** visits
the publisher. Clearing private copies also clears saved feed text.

Each feed keeps up to 500 of its
most recent items. Feed checks remove items that have been marked read for at
least 30 days. Saved bookmarks stay in your library independently of feed
history.

The **Bookmarks** section of **Import** previews Pinboard JSON or XML, browser
bookmark HTML, and plain URL lists. In Pinboard, choose **Settings → Backup →
JSON** to preserve titles, notes, tags, saved dates, and the Read later flag.
For browser bookmarks, export an HTML file from your browser's bookmark manager.
Folders become nested collections, with up to 24 levels and 160 characters per name.
The preview shows collection paths and tags separately. Links without a reading status go straight to the library by
default. An import adds new links and leaves existing bookmarks alone.

The PostgreSQL `jobs` table records requests and outcomes for private copies and
link metadata. They use the `article_capture` and `bookmark_metadata` types.
Multiple instances can share the same database. Set `CAPTURE_WORKERS` per
instance to a number from 0 to 4, default 4. Use 0 to disable article capture on
a web replica. The four-capture shared limit applies regardless of replica
count. The worker checks every second while capturing and backs off to five
seconds when idle. Requesting a private copy or retrying a failed request can
wake it immediately.

Each app process uses a PostgreSQL connection pool of up to five connections and
one separate connection for live updates while subscribed browsers are
connected. When running multiple replicas, budget for these connections per
replica.

Each process allows up to two simultaneous library exports and three link
previews, with one of each per account. Exports have a five-minute deadline.

The container bundles HaGeZi's Multi Light and TIF Mini domain feeds with their
license. Builds copy the license from the repository and fetch each list from
jsDelivr, falling back to HaGeZi’s GitHub repository if needed. Both lists must
pass validation. Startup only reads local copies. For a source checkout, run
`pnpm run bundle-domains` after building to populate `build/domain-lists/`. The
first network refresh runs after eight hours and repeats every eight hours,
keeping the last successful copy during an outage. Production logs missing or
invalid lists and pauses publisher downloads if no threat list is available.
Lookups stay in memory, and feed requests contain no bookmark URLs. To exempt a
false positive, set `PUBLISHER_DOMAIN_ALLOWLIST` to comma-separated exact
hostnames and restart the app. Exceptions apply to both lists.

When upgrading from the old capture queue, stop the old backend processes before
applying the jobs migrations. Then start the upgraded processes against the same
database. The migrations carry over pending imports and their outcomes.

The bookmark list uses the publisher preview image when available, then looks
for a prominent image in the article. `mise run backfill:thumbnails` can fill in
thumbnails from previously saved reader copies without refetching.

## For publishers

Bookmarkable’s server identifies itself as `Bookmarkable/0.1`. To block server
downloads across your site, add this group to your `robots.txt`:

```text
User-agent: Bookmarkable
Disallow: /
```

To allow live reading while opting out of private copies, send this HTTP
response header on the articles you want to exclude:

```http
X-Robots-Tag: Bookmarkable: noarchive
```

For HTML pages, you can instead put
`<meta name="Bookmarkable" content="noarchive">` in the document head.
Bookmarkable also recognizes `nocache`. These directives prevent private
copies, preview images, excerpts, and highlighting. When Bookmarkable can read
the page, it may keep the public HTML title or Open Graph title as the bookmark
label. Opening an older link can fill in a missing title. The reader can still
display live text without caching the article. HTTP `Cache-Control: no-store`
controls temporary caching.

Publisher downloads use the `Bookmarkable` crawler token and follow `robots.txt`
on each request destination, including redirects. An absent file (404 or 410)
permits downloads. Other failures to read the rules pause downloads for that
origin. A Bookmarkable-specific group takes precedence. Otherwise, a restriction
in the wildcard group or any of the `Instapaper`, `Instaparser`, `Pocket`,
`PocketParser`, `Readwise`, or `wallabag` groups blocks the download. Rules
within each group use the most specific matching path. These rules apply to
server requests. Direct mode lets the reader’s browser request publisher assets
itself.

Changing these rules does not delete existing copies. For help with previously
saved material, contact the
[instance operator](#copyright-and-publisher-rights).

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
disposable databases inside the local Postgres container. Set up the container
with `./scripts/db up` and cache dependencies with `mise run install` before
running migration tests. The migration tests connect to Postgres on loopback.

## Database and runtime

See the [PostgreSQL schema diagrams](docs/database-schema.md) for table
relationships and account ownership. Live updates use PostgreSQL
`LISTEN`/`NOTIFY` and require a session connection.

To use your own PostgreSQL server, create a dedicated development database and
set `DATABASE_URL` before running `mise run dev`. The task applies migrations to
that database and skips the local container. For a loopback-only development
session, also set `BOOKMARKABLE_DEV_USER=owner`. The commands `mise run down`
and `mise run reset` act on the project's local container and volume.

Bookmarkable requires PostgreSQL 19 or later for `ON CONFLICT DO SELECT`.
Podman uses PostgreSQL 19 with the `bookmarkable-dev-pgdata-19` volume.
If you have a PostgreSQL 18 database, back it up and
[restore into a new cluster](docs/self-hosting.md#backups-and-upgrades)
before starting the app. The local scripts refuse to start or reset a
container using the old `bookmarkable-dev-pgdata` volume. Keep that volume
until you have verified the restore.

If you're switching from Apple Container, Podman creates its own Postgres
volume. Keep the old volume until you've migrated any local data you want to
keep.

Use the Node.js and pnpm versions pinned in `mise.toml`. Review and commit
`pnpm-lock.yaml` with dependency changes. New resolutions have a 24-hour minimum
publication age. The project disables install scripts for the app and its
dependencies, pnpmfile hooks, and automatic pre/post hooks. Run intended tasks
explicitly with `pnpm run`. Biome is pinned as a development dependency.

The regression suite runs with network access disabled. The production server
can read its build, dependencies and package manifest, use worker threads and
access the network. Container startup drops subprocess and write permissions
after migrations and recording the deployment timestamp.

The server tasks bind to loopback. By default, `mise run dev` with the provided
local database opens the owner library without a sign-in prompt. Switch between
Admin and Member in Account. Both roles use the same local library and feeds.
Real sign-in sessions and production have no role switch. Use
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

Install and build with pnpm, run dbmate, then start the server with `ORIGIN` set
to the external HTTPS origin. Keep the dev-user setting off. No production
operation requires mise. Back up any existing database and stop the old app and
workers before applying the ownership migration.

Generate a private setup token with `openssl rand -hex 32` and set it as
`BOOKMARKABLE_SETUP_TOKEN` for the initial startup. Visit
`https://your-host/login#invite=<setup token>` within 24 hours. Creating a
passkey assigns the session to the existing library's owner account and consumes
the setup link. Remove the setup secret from the deployed config after
enrollment. Add a passkey on a second device or security key, then use **Admin**
to create, copy, or revoke member invite links.

### Instance policies

The sign-in page links to public terms, privacy, and browser-storage pages. Set
`LEGAL_TERMS`, `LEGAL_PRIVACY`, and `LEGAL_COOKIES` as runtime variables with
your own UTF-8 Markdown documents encoded in standard Base64 on one line. For
example, run `base64 < privacy.md | tr -d '\r\n'` and use the output as
`LEGAL_PRIVACY`. Open `/legal` to check the pages. A missing document displays a
placeholder, including on a local development server.

See [Self-hosting](docs/self-hosting.md) for a container example, upgrades,
backups, and restores.
[Invite-only accounts](docs/decisions/0002-invite-only-accounts.md) describes
authentication and library isolation.

Instrument Sans and Instrument Serif are bundled as static WOFF2 assets with
their SIL Open Font Licenses in `static/fonts/`. See the
[third-party notices](THIRD_PARTY_NOTICES.md). The app serves its own styles,
scripts, icons, and fonts. Bookmarkable fetches public raster thumbnails
server-side for the library and link preview. Captured articles can still load
publisher assets directly.
