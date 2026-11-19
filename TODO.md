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

- [x] Support **admin suspension and scheduled account deletion**. The operator
      can schedule or cancel deletion of a suspended member. When due, deletion
      uses the same cleanup and ledger as self-service deletion.

- [x] Enforce a **10,000-bookmark cap per member** across the library, Archive,
      and recoverable Trash, including concurrent saves and imports. Show the
      remaining capacity in import previews. Admin accounts are exempt.

- [x] Share a **source link and selected passages**. Owners can preview the
      exact snapshot before creating a link that anyone can open without signing
      in. Public pages load no publisher assets. Revoking a link, trashing its
      bookmark, or suspending or deleting its owner removes access.

- [ ] Revisit whether to support sharing a full saved article.
