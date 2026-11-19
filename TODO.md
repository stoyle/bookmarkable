# Bookmarkable TODO

- [ ] Add a **Private Reader** mode. Render the saved article as text and
      headings, lists, code blocks, and captions using Bookmarkable's own styles
      and fonts. Omit publisher images and other remote assets. Opening and
      reading the saved article in this mode must make requests only to the
      Bookmarkable instance. Users can still choose to open the publisher's
      page.
  - Verify that opening and scrolling a saved article with remote images,
    styles, and embeds makes zero requests to external servers.
  - Explain in the hosted service's privacy policy that the existing layouts can
    contact publisher servers to load assets. Describe Private Reader once it
    ships, including that saving or refreshing a link can still fetch the source
    from the Bookmarkable server.

- [ ] Add **self-service account deletion**. Let signed-in users export their
      library first and explicitly confirm permanent deletion. Remove their
      account and library from the live database and end all sessions.
  - Verify that deletion leaves other accounts intact and prevents queued
    captures from recreating deleted data.
  - Explain in the hosted service's privacy policy that backup copies expire
    under the hosting provider's normal retention schedule. Ensure a restore
    honors deletions made after the backup.

- [ ] Support **admin suspension and scheduled account deletion**. Use the
      existing account-disable control for suspension. Let the operator schedule
      and cancel deletion of a suspended account, and reuse the self-service
      deletion process when deletion comes due.
  - In the hosted service terms, explain that the operator may suspend accounts
    and schedule them for deletion for abuse or excessive use, such as unusually
    large uploads. Set the notice and export rules before publishing.

- [ ] Start with a **10,000-bookmark cap per account**. Count bookmarks in the
      library, Archive, and recoverable Trash. Enforce the cap on the server for
      all save and import paths, including concurrent requests. Show the
      available capacity in import previews and explain when the limit blocks a
      save. Reaching the cap blocks new bookmarks without suspending the
      account.

- [ ] Share a **saved article by link**. Let the owner create and revoke a
      read-only link that anyone with the URL can open or forward without
      signing in. Start with the source link and selected highlights and notes.
      Revisit sharing the full saved article separately.
  - Let owners choose which highlights and notes to include and preview the
    exact shared page. Save a snapshot so later private edits stay private.
  - Disable access when the link is revoked, the bookmark goes to Trash, or the
    owner's account is suspended or deleted.
  - Use the Private Reader approach so loading the shared page makes no requests
    to external servers.
