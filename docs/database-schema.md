# PostgreSQL schema

The diagrams show the stored relationships and selected columns. The
[dbmate migrations](../migrations/) define the full schema, including indexes,
constraints, and row-level security policies.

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
        text[] tags
        text article_text
        tsvector search_vector
        integer latest_version
        timestamptz read_at
        timestamptz archived_at
        timestamptz trashed_at
    }
    bookmark_versions {
        uuid bookmark_id PK, FK
        integer version PK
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
  version without creating a new article revision. A Reader highlight references
  `(bookmark_id, version)` and stores its offsets and quote. A bookmarklet
  passage stores the quote with no version or offsets.
- **Capture storage.** `capture_storage` tracks saved version bytes by owner.
  Version writes and deletions update it transactionally. A write that would
  take a member over the limit rolls back with the previous copies intact.
- **Reading positions.** The key includes the bookmark, version number and
  layout. `reading_progress.version` and `bookmarks.latest_version` are version
  numbers maintained by the app. The foreign key for a position points to the
  bookmark.
- **Share snapshots.** Owners preview a draft containing the source URL and
  selected quotes and notes. Publishing makes that snapshot readable through its
  share link. Trashing a bookmark or suspending its owner revokes the links.
  Deleting the bookmark cascades to its share rows.

## Library ownership and capture

```mermaid
erDiagram
    direction TB
    app_users ||..o{ bookmarks : "owns bookmarks"
    app_users ||..o{ saved_searches : "owns filters"
    app_users ||--o| import_capture_control : "sets pause"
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
- **Member bookmark limit.** An insert trigger serializes inserts for each
  member and enforces a 10,000-bookmark cap that includes archived bookmarks and
  Trash still within its 24-hour recovery window. Admins are exempt.
- **Jobs.** `article_capture` jobs require a bookmark. The composite foreign key
  `(bookmark_id, owner_id)` ties a job to a bookmark owned by the same account.
  Each import batch groups individual attempts. The per-owner pause setting
  governs automatic import claims.
- **Live updates.** Postgres `LISTEN`/`NOTIFY` signals library changes to the
  owning account's event streams.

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
    account_deletions {
        uuid user_id PK
        timestamptz deleted_at
    }
```

The setup invite binds to the existing owner. Member invites have no
`setup_user_id` and create an account when redeemed. `app_auth_challenges`
stores short-lived WebAuthn challenges. Its optional `user_id` is application
context. The independent `app_auth_limits` table tracks counters and reset times
by rate-limit key. dbmate tracks applied versions in `schema_migrations`.

New accounts start with `onboarding_pending` set. Finishing or skipping the tour
clears it. Existing accounts can start the tour from Account.

Deleting a member account cascades to its passkeys, sessions, bookmarks, saved
searches, capture jobs, and queue controls. The app records the member ID and
deletion time in `account_deletions` in the same transaction. The ledger has no
foreign key to `app_users` so it can record accounts that have been removed.
Operators can use the
[deletion replay script](../scripts/replay-account-deletions.sql) to honor those
deletions after restoring an older backup. Only suspended members can have a
scheduled deletion. Restoring access clears the schedule. A background sweep
locks due accounts in batches and uses the same deletion ledger as self-service
deletion.

See [Invite-only accounts](decisions/0002-invite-only-accounts.md) for the
account design and [Invite-only deployment](../README.md#invite-only-deployment)
for database role provisioning.
