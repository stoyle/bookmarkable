# Bookmarkable

Bookmarkable is a private web app for saving links, reading articles later, and
finding saved material again. Start with a personal library and a path to
hosting it on the web.

## Product decisions

- Default the app to light mode. Let the user toggle dark mode and remember
  their choice across visits.
- Every saved URL becomes a bookmark and enters **Read later**. Marking a
  bookmark read removes it from the queue and keeps it in the library. Make it
  easy to mark it unread and put it back in the queue.
- Desktop capture starts with a bookmarklet that saves the current page and
  shows a brief confirmation. Keep a paste-URL dialog with a preview that lets
  the user decide whether to save. A failed preview or extraction should still
  leave a way to save and revisit the link.
- Keep the library sidebar collapsible and remember its state. Provide keyboard
  navigation and a visible shortcuts guide with a setting for single-key
  shortcuts.
- Give the article a full-page reader with comfortable typography and a clear
  way back to the library or queue. Keep **Open original** and the reading-state
  action easy to reach. Let users clear items from the queue without opening
  them. Provide reader shortcuts for returning to the list, opening the
  original, and changing the reading state.
- Store sanitized article HTML that preserves the structure of headings,
  paragraphs, lists, code blocks, figures, and captions. Images load from their
  original URLs. Keep the reader usable when an image is unavailable.
- Open the original layout when available. Render the publisher's sanitized HTML
  and styles in a sandboxed frame without scripts. Keep the extracted Reader
  view available from the toolbar.
- Make tags optional at capture and editable from the library. Search should
  update as the user types, with a debounce and shareable filter URLs. Match
  titles, URLs, notes, and extracted article text, with tag filters and excerpts
  that show why a result matched.

## Stack and local development

- Use TypeScript and SvelteKit, with Deno for the runtime and dependency
  management. Commit the dependency lockfile and use frozen installs. Share Zod
  schemas where browser and server validate the same input. Validate submitted
  data on the server before writing it.
- Commit coherent, working increments as you build features.
- Add repeatable regression tests for behavior changed by a feature or fix.
- Prefer platform APIs and add dependencies only when they solve a clear
  problem. Choose actively maintained projects with established maintainers.
- Give Deno tasks explicit permissions that fit their work. Limit production
  file access to the build and its dependencies.
- Use Postgres locally and plan for managed Postgres when hosted. Connect
  through `DATABASE_URL` and use Postgres full-text search initially.
- Use mise to pin project tools and provide the development tasks. On this Mac,
  run local Postgres with Apple's `container` runtime. Treat installation of the
  full container runtime as machine setup.
- Design `mise run dev` to start the local database, wait for it, apply
  migrations, and launch the app. `mise run down` should stop the project
  database and keep its data. `mise run reset` should recreate only the
  project's disposable development data.
- Prefer Helium when opening an external browser for development or
  verification. The bookmarklet is intended to work across browsers, including
  Helium, Orion, Zen, and Safari.
