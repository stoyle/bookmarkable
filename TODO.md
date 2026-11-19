# Bookmarkable TODO

- [x] Add a **Private Reader** switch in the library. Show saved text and its
      structure with Bookmarkable's own styles and fonts. Skip publisher assets
      and link thumbnails. Users can still open the publisher's page.
  - [ ] Verify the request log while opening and scrolling a saved article with
        remote images, styles, and embeds.

- [x] Add **self-service account deletion** for signed-in members. Let members
      export their library first and require recent authentication and explicit
      confirmation. Delete their account, library, sessions, and capture jobs
      and record the deletion for replay after a backup restore.

- [ ] Support **admin suspension and scheduled account deletion**. Use the
      existing account-disable control for suspension. Let the operator schedule
      and cancel deletion of a suspended account, and reuse the self-service
      deletion process when deletion comes due.
  - In the hosted service terms, explain that the operator may suspend accounts
    and schedule them for deletion for abuse or excessive use, such as unusually
    large uploads. Set the notice and export rules before publishing.

- [x] Enforce a **10,000-bookmark cap per member** across the library, Archive,
      and recoverable Trash, including concurrent saves and imports. Show the
      remaining capacity in import previews. Admin accounts are exempt.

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
