# Bookmarkable

Bookmarkable is a private web app for saving links, reading articles later, and
finding saved material again. Start with a personal library and a path to
hosting it on the web.

## Start here

- See [README.md](README.md) for local setup, routine commands, and
  troubleshooting.
- See [Self-hosting](docs/self-hosting.md) for deployment requirements and
  [Invite-only accounts](docs/decisions/0002-invite-only-accounts.md) for the
  sign-in and library ownership design.

## Product decisions

- Default to the Garden light theme. Let users pick a light or dark palette, or
  let Slate follow the device appearance. Remember the choice across visits.
  Apply the palette to the app and Reader view. Preserve the publisher's colors
  in Original layout.
- Every saved URL becomes a bookmark and enters **Read later**. Marking a
  bookmark read removes it from the queue and keeps it in the library. Make it
  easy to mark it unread and put it back in the queue.
- Desktop capture starts with a bookmarklet that saves the current page and
  closes the capture window as soon as the save succeeds. Keep a paste-URL
  dialog with a preview that lets the user decide whether to save. A failed
  preview or extraction should still leave a way to save and revisit the link.
  The bookmarklet can also carry selected text. iPhone capture uses the share
  sheet through a manually configured Apple Shortcut and uses the same automatic
  save as the bookmarklet. Clear the capture fragment before writing. The
  shortcut requires a reachable private instance.
- Keep the library sidebar collapsible and remember its state. Provide keyboard
  navigation and a desktop shortcuts guide with a setting for single-key
  shortcuts. Use **D** to move the focused bookmark or open article to Trash.
- On phones, put Read later, Feeds, and Library in the bottom tab bar. Put
  secondary links in its dismissible More menu. Give bookmark titles two lines
  and keep their actions accessible below the text.
- Give the article a full-page reader with comfortable typography and a clear
  way back to the library or queue. Keep **Open original** and the reading-state
  action easy to reach. Let users clear items from the queue without opening
  them. Provide reader shortcuts for returning to the list, opening the
  original, and changing the reading state. Read later has an oldest-first sort,
  reading-time estimates, and a read-and-advance action. Keep one resumable
  position per bookmark, version, and layout while reading from Read later.
  Continue reading opens the most recent unfinished article in Read later. Keep
  the progress display optional per browser. Marking read at the end of the
  clean Reader view is an opt-in preference and requires a user scroll.
- Store sanitized article HTML that preserves the structure of headings,
  paragraphs, lists, code blocks, figures, and captions. Images load from their
  original URLs. Keep the reader usable when an image is unavailable.
- Default to the original layout when available and remember the browser's
  layout preference. Render the publisher's sanitized HTML and styles in a
  sandboxed frame with an opaque origin. Allow only the app's nonced bridge for
  numeric scroll messages and the supported Reader shortcuts. Keep the layout
  switch in the reader toolbar and bookmark details and history in the same menu
  in both layouts.
- Make tags optional at capture and editable from the library. Search should
  update as the user types, with a debounce and shareable filter URLs. Match
  titles, URLs, notes, and extracted article text, with tag filters and excerpts
  that show why a result matched. Multi-tag filters match every selected tag.
  Bulk actions apply to explicitly selected bookmarks on the current page.
- Star saved articles from the lists and the reader with the star button or
  **S**. Keep stars independent of reading state and show them in Starred.
- Preserve a Reader highlight's exact range and quote with its saved version.
  Show bookmarklet passages alongside highlights and keep their publisher
  selection as a quote. Link Reader highlights to the saved range and show
  passage counts in the library and reader. Keep passage notes editable and
  include them in the library export.
- Keep the versioned JSON export portable. Include bookmark metadata, lifecycle
  and reading state, progress, saved article versions, and passages. Omit
  expired trash and keep original image URLs.
- Keep health reviews local to the recorded capture outcomes and suggest URL
  duplicates for manual review. Save named library filters as normalized URLs.
  Generate offline copies only on request, from the selected saved version.
  Offer a standalone reading layout by default and a publisher layout when
  available. Embed bounded publisher assets through the shared public URL checks
  and block remote resources and scripts in the downloaded document.
- Preview bookmark imports before writing. Accept Pinboard JSON/XML, browser
  bookmark HTML, and plain URL lists. Keep existing bookmarks in place on
  conflicts and preserve imported metadata. Queue one background capture attempt
  per newly imported link. Claim attempts durably and pace them across workers
  and per hostname. Keep manual refresh available after failure. The live
  Capture queue page persists the pause setting. Pause blocks new automatic
  claims and lets already-claimed fetches finish. Opening a queued article
  explicitly prioritizes that single capture and counts toward the same limits.
  Store new background work in the PostgreSQL `jobs` table with a `type`;
  article capture uses `article_capture`. Commit claims before network I/O, cap
  article concurrency across backends, and preserve the automatic outcome when
  manually retrying.
- Keep RSS and Atom subscriptions and item read state separate from bookmarks.
  Refresh due feeds while a signed-in browser is using the app. In production,
  check hourly for subscriptions without a successful refresh in 24 hours. Reuse
  publisher-authorized public feed snapshots and keep subscription state
  private. Fetch linked articles for capture only when they are explicitly
  saved.

- Require a session for private data and use a short-lived single-use invite to
  enroll a passkey. Keep invitation and member access management in the admin
  page. Admins have the same per-library visibility as members.
- Use the restricted library role and per-transaction user context for all
  request-facing library queries and exports. Keep cross-account data access
  confined to background workers and narrowly scoped account operations. Route
  live notifications only to the owner. Test with two accounts.

## Stack and local development

- Use TypeScript and SvelteKit, with Node.js for the runtime and pnpm for
  dependency management. Keep install scripts and automatic pre/post hooks
  disabled. Commit the dependency lockfile and use frozen installs. Share Zod
  schemas where browser and server validate the same input. Validate submitted
  data on the server before writing it.
- Commit coherent, working increments as you build features.
- Add repeatable regression tests for behavior changed by a feature or fix.
- Prefer code that explains itself. Keep comments for constraints or reasons the
  code cannot convey and for required tooling directives. Remove comments when
  their explanation no longer applies.
- Follow project rules in the implementation. A comment or tooling suppression
  never creates an exception to a project rule.
- Avoid `any` and type assertions. Narrow values with runtime checks, especially
  when reading JSON or browser storage. Use an assertion only when TypeScript
  cannot express an established invariant, and explain why it is safe.
- Use `ChoicePicker` for dropdown choices in Bookmarkable. The standard test
  suite rejects native `<select>` elements in application templates.
- Prefer platform APIs and add dependencies only when they solve a clear
  problem. Choose actively maintained projects with established maintainers.
- Dismiss transient menus and popovers on Escape or an outside click. Return
  focus to the trigger on Escape. Use the shared popup dismissal action for
  pop-up details elements. Keep inline disclosures open as users read them.
- Let dialogs dismiss on Escape and a backdrop click when it is safe to leave.
  Use `use:dismissibleDialog` and honor any in-flight operation that blocks
  dismissal. The standard test suite checks that app dialogs use this action.
- Bundle app fonts, styles, scripts, and icons with the app. Serve library and
  link-preview thumbnails from Bookmarkable using the bounded public raster
  downloader. Captured articles may load publisher assets through their reader
  rendering paths.
- Give Node.js tasks explicit permissions that fit their work. Limit production
  file access to the build and its dependencies.
- Use Postgres and connect through `DATABASE_URL` so deployment can use
  self-managed or managed Postgres. Use Postgres full-text search.
- Use dbmate for versioned SQL migrations in `migrations/`. Test migration
  changes with `mise run test:migrations`.
- Keep captured HTML in `bookmark_versions`. Keep the current extracted text on
  `bookmarks` for full-text search.
- Keep public-page preview and capture on the shared `fetchPublicPage` path in
  `src/lib/server/public-url.ts`. Sanitize stored article HTML and keep original
  layouts in the sandbox with only the app’s nonced bridge. The `/updates` event
  stream uses Postgres `LISTEN`/`NOTIFY` and needs a session connection.
- Use mise to pin project tools and provide the development tasks. On this Mac,
  run local Postgres with Apple's `container` runtime. Treat installation of the
  full container runtime as machine setup.
- Design `mise run dev` to start the local database, wait for it, apply
  migrations, and launch the app. `mise run down` should stop the project
  database and keep its data. `mise run reset` should recreate only the
  project's disposable development data.

## UI iteration and verification

- Use the browser built into Codex for hands-on UI iteration and shared review.
  Reuse the running local app when available. Use Helium for standalone browser
  verification. The bookmarklet is intended to work across browsers, including
  Helium, Orion, Zen, and Safari.
- For changes to UI interactions, exercise the changed controls in a browser
  against representative content. Verify the visible result as well as the
  selected option or URL. For Reader modes, switch in both directions and check
  the rendered layout and image requests. For feed items, choose a mode from the
  feed excerpt and verify that it opens the full article. Include an article
  whose clean Reader has no images. HTTP status, server-rendered markup, and
  build checks alone do not verify browser interactions. If browser verification
  is blocked, identify the specific unverified behavior when reporting the
  result.
- For Feed picker changes, select a single feed and a folder at phone width.
  Check that the selected label, URL, and visible feed items agree, then return
  to All feeds.
- Use a disposable Postgres database for automated browser flows that save or
  delete bookmarks. Preserve the owner's saved library.
- Verify code changes with `mise run check` and `mise run test`. Run
  `mise run build` for changes that affect the production server or bundles.
