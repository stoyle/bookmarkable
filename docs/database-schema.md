# PostgreSQL schema

The diagrams show the stored relationships and selected columns. The
[dbmate migrations](../migrations/) define the full schema, including indexes,
constraints, and row-level security policies.

Start with the [app overview](../README.md#how-bookmarkable-works), then follow
the part of the model you need.

- [Library ownership and capture](#library-ownership-and-capture)
- [Bookmarks, article versions, and reading](#bookmarks-article-versions-and-reading)
- [Feeds and reading sessions](#feeds-and-reading-sessions)
- [Accounts and sign-in](#accounts-and-sign-in)
- [Assistant access](#assistant-access)
- [Instance records](#instance-records)

In the diagrams, a fork means many and a circle means optional. A solid line
means the parent key forms part of the child’s primary key. Dashed lines show
other foreign keys. The column lists are intentionally selective.

## Bookmarks, article versions, and reading

```mermaid
erDiagram
    direction TB
    bookmarks ||--o{ bookmark_versions : "has versions"
    bookmarks ||..o{ bookmark_highlights : "has passages"
    bookmarks ||--o{ reading_progress : "has positions"
    bookmarks ||..o{ bookmark_shares : "has share snapshots"
    bookmark_versions |o..o{ bookmark_highlights : "anchors highlights"

    bookmarks {
        uuid id PK
        uuid owner_id FK
        text url
        bytea url_digest
        text_array tags
        boolean starred
        text article_text
        tsvector search_vector
        integer latest_version
        timestamptz read_at
        text added_via
        jsonb feed_snapshot
        timestamptz trashed_at
    }
    bookmark_versions {
        uuid bookmark_id PK, FK
        integer version PK
        uuid capture_owner_id FK
        timestamptz captured_at
        text article_text
        text article_html
        text original_html
        jsonb metadata
        text_array reader_images
    }
    bookmark_highlights {
        uuid id PK
        uuid bookmark_id FK
        integer version FK
        text live_revision
        integer start_offset
        integer end_offset
        text quote
        text note
    }
    reading_progress {
        uuid bookmark_id PK, FK
        integer version PK
        text layout PK
        integer offset_px
        integer extent_px
        timestamptz updated_at
    }
    bookmark_shares {
        uuid id PK
        uuid bookmark_id FK
        uuid owner_id FK
        text source_url
        jsonb passages
        timestamptz published_at
    }
```

- **Bookmarks and search.** URL deduplication uses `(owner_id, url_digest)`.
  Tags live in `bookmarks.tags`. The current extracted text feeds the indexed
  full-text search vector alongside the bookmark title, URL, and notes.
- **Versions and passages.** Saved HTML and publisher metadata live in
  `bookmark_versions`. A successful refresh can update metadata on the latest
  version without creating a new article revision. A saved highlight references
  `(bookmark_id, version)`. A live highlight uses `live_revision` to match the
  extracted text. Both store offsets and the quote. A bookmarklet passage stores
  the quote without a version, revision or offsets.
- **Capture storage.** `capture_storage` tracks saved version bytes by owner.
  Version writes and deletions update it transactionally. A write that would
  take a member over the limit rolls back with the previous copies intact.
- **Reading positions.** The key includes the bookmark, version number and
  layout. `reading_progress.version` and `bookmarks.latest_version` are version
  numbers maintained by the app. The foreign key for a position points to the
  bookmark. Version zero represents live reading in the text layout.
- **Legacy share snapshots.** The table holds drafts and snapshots from earlier
  releases. The app no longer reads or creates these records. Deleting a
  bookmark cascades to its legacy share rows.

## Library ownership and capture

```mermaid
erDiagram
    direction TB
    app_users ||..o{ bookmarks : "owns bookmarks"
    app_users ||..o{ saved_searches : "owns filters"
    app_users ||--o| import_capture_control : "sets pause"
    app_users ||--o| capture_storage : "tracks bytes"
    app_users ||..o{ jobs : "owns jobs"
    bookmarks |o..o{ jobs : "has jobs"

    app_users {
        uuid id PK
        text role
    }
    bookmarks {
        uuid id PK
        uuid owner_id FK
    }
    saved_searches {
        uuid id PK
        uuid owner_id FK
        text name
        text path
    }
    import_capture_control {
        uuid owner_id PK, FK
        boolean paused
    }
    jobs {
        uuid id PK
        uuid owner_id FK
        uuid bookmark_id FK
        text type
        text state
        text source
        uuid batch_id
        uuid claim_id
        timestamptz requested_at
        text error_code
    }
```

- **Isolation.** Request-facing queries run under the restricted
  `bookmarkable_library` role with the account ID set for the transaction.
  Row-level security scopes bookmarks, saved searches, jobs, and queue controls
  by owner. Versions, passages, and positions inherit access through their
  bookmark. Admins have the same library visibility as members.
- **Library views.** Read later selects active bookmarks with a null `read_at`.
  The star is independent of read status. `trashed_at` starts the recovery
  window. Saved searches store filter paths and run against current bookmarks.
  [Imports](../src/lib/server/library-import.ts) write to the same tables.
  [Exports](../src/lib/server/library-export.ts) read them back.
- **Member bookmark limit.** An insert trigger serializes inserts for each
  member and enforces a 10,000-bookmark cap that includes Trash during its
  24-hour recovery window. Admins are exempt.
- **Jobs.** `bookmark_metadata` fills in link details. `article_capture`
  requests a private copy for a bookmark. The composite foreign key
  `(bookmark_id, owner_id)` ties a job to a bookmark owned by the same account.
  Each import batch groups individual attempts. The per-owner pause setting
  governs automatic import claims.
- **Live updates.** Postgres `LISTEN`/`NOTIFY` signals library changes to the
  owning account's event streams.

## Feeds and reading sessions

```mermaid
erDiagram
    direction TB
    app_users ||..o{ feed_folders : owns
    app_users ||..o{ feed_subscriptions : follows
    feed_folders |o..o{ feed_subscriptions : groups
    feed_subscriptions ||..o{ feed_items : contains
    app_users ||..o{ feed_hide_rules : configures
    app_users ||--o{ feed_reading_sessions : resumes

    feed_subscriptions {
        uuid id PK
        uuid owner_id FK
        uuid folder_id FK
        text url
        timestamptz next_refresh_at
    }
    feed_items {
        uuid id PK
        uuid feed_id FK
        bytea item_key
        bytea url_digest
        timestamptz read_at
        boolean keep_visible
    }
    feed_reading_sessions {
        uuid owner_id PK, FK
        bytea scope PK
        uuid_array items
    }
```

- **Subscription and refresh.** A subscription belongs to one account and can
  sit in one folder. Deleting a folder leaves its subscriptions unfiled.
  Refreshes identify entries by `(feed_id, item_key)`. Two people following the
  same URL have independent entries and read timestamps.
- **Visibility and order.** Hide rules can apply across the inbox or to arrays
  of folder and feed IDs. The `feed_item_hides` view exposes matches. An
  individual entry can override a rule with `keep_visible`. Reading view
  snapshots ordered entry IDs by account and filter context so marking a story
  read does not shift the remaining entries under the reader.
- **Saving a story.** [Feed actions](../src/lib/server/feed-item-actions.ts) use
  the same save path as other bookmarks. The inbox matches a bookmark by owner
  and URL digest. There is no foreign key from the bookmark to the feed item.
  Feed read status and the bookmark’s Read later status are independent.

Follow the [inbox, refresh and reading queries](../src/lib/server/feeds.ts) and
[rule matching](../src/lib/server/feed-hide-rules.ts).

## Accounts and sign-in

```mermaid
erDiagram
    direction TB
    app_users ||..o{ app_passkeys : "registers passkeys"
    app_users ||..o{ app_sessions : "has sessions"
    app_users |o..o| app_invites : "can have setup invite"
    app_invites |o..o{ app_auth_challenges : "can start enrollment"

    app_users {
        uuid id PK
        text name
        text role
        timestamptz disabled_at
        boolean onboarding_pending
        timestamptz deletion_scheduled_at
    }
    app_passkeys {
        text id PK
        uuid user_id FK
        bytea public_key
        bigint sign_count
    }
    app_sessions {
        text token_hash PK
        uuid id UK
        uuid user_id FK
        timestamptz expires_at
        timestamptz authenticated_at
    }
    app_invites {
        text token_hash PK
        uuid setup_user_id FK
        timestamptz expires_at
        timestamptz used_at
        timestamptz revoked_at
    }
    app_auth_challenges {
        text token_hash PK
        text kind
        text invite_hash FK
        uuid user_id
        timestamptz expires_at
    }
```

The setup invite binds to the existing owner. Member invites have no
`setup_user_id` and create an account when redeemed. `app_auth_challenges`
stores short-lived WebAuthn challenges. Its optional `user_id` is application
context.

New accounts start with `onboarding_pending` set. Finishing or skipping the tour
clears it. Existing accounts can start the tour from Account.

Deleting a member account cascades to its passkeys, sessions, bookmarks, saved
searches, capture jobs, queue controls, feeds and related MCP grants. The app
records the member ID and deletion time in `account_deletions` in the same
transaction. The ledger has no foreign key to `app_users` so it can record
accounts that have been removed. Operators can use the
[deletion replay script](../scripts/replay-account-deletions.sql) to honor those
deletions after restoring an older backup. Only suspended members can have a
scheduled deletion. Restoring access clears the schedule. A background sweep
locks due accounts in batches and uses the same deletion ledger as self-service
deletion.

See [Invite-only accounts](decisions/0002-invite-only-accounts.md) for the
account design and [Invite-only deployment](../README.md#invite-only-deployment)
for database role provisioning.

## Assistant access

```mermaid
erDiagram
    direction LR
    app_users ||..o{ app_sessions : authorizes
    app_sessions ||..o{ mcp_grants : issues

    app_sessions {
        uuid id UK
        uuid user_id FK
        timestamptz expires_at
    }
    mcp_grants {
        uuid id PK
        uuid session_id FK
        text client_id
        text resource
        text scope
        text code_hash UK
        text access_hash UK
        timestamptz expires_at
    }
```

1. The [consent page](../src/routes/oauth/authorize/+page.server.ts) binds
   approval to the signed-in session and request. The grant references
   `app_sessions.id`, a unique ID separate from the session token hash.
2. [OAuth code exchange](../src/lib/server/mcp-auth.ts) checks the client,
   callback, resource and PKCE verifier. It replaces the short-lived code hash
   with a token hash in the same row. Access ends within 24 hours or at session
   expiry, whichever comes first.
3. The [MCP endpoint](../src/routes/mcp/+server.ts) checks the bearer token on
   each request. The [tool registry](../src/lib/server/mcp.ts) exposes only
   granted tools and runs them in the owner’s library context. Revoking the
   grant removes that connection. Deleting the session removes all its grants.

The [MCP guide](mcp.md) maps user tasks to permissions.

## Instance records

The administrator contact inbox uses `contact_messages`. Visitors can submit a
message without an account, so there is no library owner relationship.
`app_auth_limits`, `account_deletions` and `schema_migrations` also have
independent lifetimes. They track rate limits, completed account deletions and
applied migrations respectively.
