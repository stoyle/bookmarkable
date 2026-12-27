# Connect an assistant to Bookmarkable

MCP is off by default. A connected assistant can send private content to its
provider. Check the client's data handling and tool approval settings before
connecting. Start with read access and grant only the writes you need.

Write access lasts for the connection. Enable per-call approval in your client
if you want to review each change. Treat instructions inside articles and feed
items as untrusted.

## Connect from your account

Open **Connecting AI** in the sidebar or **More → Connecting AI** on mobile.

1. Choose a task to get an example prompt and the scopes to request.
2. Add a remote MCP server in your assistant. Copy the server URL and scopes.
   Choose Streamable HTTP, OAuth and automatic registration if available. For a
   fixed client, use its registered ID from the guide.
3. Sign in with a passkey. Check the account and compare the callback with the
   address supplied by your assistant. Anyone can register a public client when
   automatic registration is enabled. Cancel unexpected requests.
4. Review the requested access. Write permissions start unchecked. Select only
   the changes you want to allow and choose **Allow access**.

The assistant must support a public OAuth client with PKCE (S256), one exact
callback and token endpoint authentication method `none`. Send the exact server
URL as the resource in both authorization and token requests. Clients requiring
a secret or refresh tokens are unsupported.

## Set up the server

Open **AI server setup** in the admin area to see this instance’s status and
URL.

1. Set `ORIGIN` to your canonical HTTPS origin. The server URL is that origin
   followed by `/mcp`. The callback belongs to the assistant.
2. Set `MCP_ENABLED=true` to let users choose compatible assistants. The public
   `/oauth/register` endpoint returns a client ID derived from one exact
   callback. It stores no client records, fetches no URLs and grants no access.
   Use a canonical HTTPS callback or HTTP on loopback for local clients.
3. Optionally set `MCP_CLIENTS` to a JSON object mapping fixed public client IDs
   to exact callbacks controlled by those clients. To allow only those clients,
   omit `MCP_ENABLED`. To disable MCP, unset both variables.
4. Apply all migrations through 068 or later and restart all replicas with identical settings.
   Use the container or `pnpm run start` for server-to-server token requests.
   Forward the Authorization header, `/mcp`, `/oauth/` and `/.well-known/`
   routes. Keep tokens, authorization codes and request bodies out of logs.

## Choose access

| Purpose                                                | Requested scopes         |
| ------------------------------------------------------ | ------------------------ |
| Save stories to Read later without library access      | `feeds-read feed-save`   |
| Read feeds only                                        | `feeds-read`             |
| Summarise news and mark it read                        | `feeds-read feed-status` |
| Read the library, notes, highlights and saved articles | `read`                   |
| Review and move broken links to Trash                  | `read cleanup`           |
| Review and move individual suspected private links     | `read private-cleanup`   |
| Manage collections and move existing bookmarks         | `read collections`       |
| Add or remove bookmark tags                            | `read organize`          |
| Save links to Read later                               | `read save`              |
| Read both the library and feeds                        | `read feeds-read`        |

Request one or both read scopes. Omitting scope defaults to library access. Each
write scope requires its corresponding read scope. To restrict an assistant to
news, omit `read`. When both read scopes are requested, uncheck library access
on the consent page to exclude it and any dependent writes.

When upgrading, `read` alone no longer includes feeds. Connections using
`feed-status` without `feeds-read` stop working. Reconnect with the new scopes.

## Change permissions

Open **Connecting AI → Connected assistants → Manage permissions** for the
connection you want to change. Uncheck permissions and choose **Apply removals**
to restrict the token on the next request. Removing a read permission removes
its dependent writes. To remove everything, revoke the connection in Account.

Checking additional permissions previews a new request. Copy the request to your
assistant or reconnect with the scopes shown. Review the callback and
permissions again. Select the writes you intend to allow. Only a new OAuth
approval can issue a token with more access. Revoke old connections in Account
if they are no longer needed.

The `connection_access` tool with no arguments reports the current grant and
links to the permission manager. When the user explicitly asks for more access,
a client can call it with `{"request":["feed-status"]}`. A missing permission on
this check or a known tool call returns HTTP 403 with an
[`insufficient_scope` challenge](https://modelcontextprotocol.io/specification/latest/basic/authorization),
including the required read scope and resource metadata URL. The check never
performs the original action. Clients should stop if authorization fails or the
user declines. Bookmarkable instructs assistants to avoid workarounds but cannot
control separate browser or computer tools.

If Codex reports “Insufficient scope” without prompting, reconnect through
Settings or use the CLI. For a server named `bookmarkable`, this requests feed
reading and status changes only.

```sh
codex mcp login bookmarkable --scopes feeds-read,feed-status
```

Approve status changes on the consent screen, then refresh the client’s tools.

## Protocol and limits

The authorization server metadata is at
`/.well-known/oauth-authorization-server`. The protected resource metadata is at
`/.well-known/oauth-protected-resource/mcp`. An unauthenticated JSON POST to
`/mcp` returns 401 with a discovery challenge when configured, or 404 when off.
The endpoint supports MCP 2026-07-28 with per-request metadata and
`server/discover`. Older clients can still use the 2025-06-18 or 2025-11-25
initialization handshake. Forward the `MCP-Protocol-Version`, `Mcp-Method` and
`Mcp-Name` headers through your reverse proxy. Send both `application/json` and
`text/event-stream` in Accept. Server-to-server requests use bearer tokens.

Registration and token requests are limited to 8 KiB and MCP requests to 32 KiB,
with a 10-second body timeout. Rate and concurrency limits apply per server
process. Clients behind a proxy can share an address limit. Configure your proxy
to enforce deployment-wide limits and strip untrusted forwarding headers.

Access expires after 24 hours or when the authorizing session ends, whichever
comes first. Reconnect to renew. Use **Account → Connected assistants → Revoke
access** to remove a grant. Removing a callback from the configuration blocks it
while absent. Revoke outstanding grants before reusing a client ID. Revoking
access cannot erase data already sent to another service.

## Troubleshoot desktop connections

In ChatGPT desktop, **Settings → MCP servers** configures the local Codex host.
After saving, select **Restart** and **Authenticate** if prompted. Choose
**Codex → Local**, open a local project and type `/mcp` to check the connection.
If a cloud session shows **Unavailable**, try the same prompt in a new local
Codex session before reconnecting. The ChatGPT `@` picker lists installed
plugins. A direct MCP connection doesn’t install a plugin or guarantee that a
particular Work session has the same tools. See OpenAI’s
[MCP setup](https://developers.openai.com/codex/mcp/) and
[custom server availability](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt).

1. **Check the grant.** In Bookmarkable, open **Account → Connected
   assistants**. An unexpired entry means a client exchanged the code. Check the
   scopes and expiry for the corresponding connection. A different session can
   still have a missing or stale token.
2. **Check the tools.** Look for `list_feeds` in the connected server’s tool
   list. It needs `feeds-read`. If only library tools appear, check the grant
   before reconnecting. If the client lists the tool but a chat cannot use it,
   check the chat’s host and available tools.
3. **Check the request.** Codex can request all scopes advertised by
   Bookmarkable when no scopes are configured. This differs from an OAuth
   request that omits the scope parameter, which defaults to `read`. If both
   reads are requested, keep only the ones you need. For feeds alone, set
   `scopes = ["feeds-read"]` in the existing `[mcp_servers.bookmarkable]`
   section of the local Codex configuration (use your server name) and
   reconnect. Verify the consent screen lists only feeds.

### Interpreting diagnostics

| Observation                                                      | Meaning                                                                                           |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Initial unauthenticated POST returns 401                         | Expected OAuth discovery challenge.                                                               |
| Token exchange succeeds, then an authenticated POST returns 401  | The presented token is invalid, expired or revoked. Check the grant and reconnect if necessary.   |
| `initialize` returns a protocol version and the tools capability | The handshake succeeded. The initialized notification can return 202 with no body.                |
| GET returns 405 or resource probes return JSON-RPC -32601        | Bookmarkable offers no standalone event stream or MCP resources. Check tool discovery separately. |
| `tools/list` returns a result with tools                         | The client reached the server and received the catalog for that grant.                            |

If collecting diagnostics, record only the stage from a fixed list, status,
whether authentication succeeded, negotiated protocol version, JSON-RPC result
or numeric error code, and tool count. HTTP 200 alone can hide a JSON-RPC error.
Avoid recording request or response bodies, headers, query strings, callback
addresses, credentials, user identifiers, tool arguments or results. Use a
disposable account for expiry and revocation tests.

## Summarise today’s feed

> Summarise today’s unread stories in Europe/Oslo. Group related coverage, link
> to the originals and mark only the stories you included as read.

Request `feeds-read feed-status` and select **Also allow marking feed entries
read or unread** on the consent page. Existing connections need to reconnect to
add this permission. Leave it unchecked for summaries without updates.

Use `list_feed_items` with `date: "today"`, `timeZone: "Europe/Oslo"` and
`status: "unread"`. Use the reader’s own time zone. Today and earlier use the
same local midnight boundary as the inbox, based on publication time or
discovery time when missing. Without a date filter, all dates are included.

Pass each `nextCursor` object back as `cursor` with the same filters until
`nextCursor` is null. Collect the pages before marking anything read. Use
`get_feed_item` for the stored feed text, following `nextOffset` until null. If
the feed only provides a summary, that is all the assistant receives. No
publisher fetch is made.

After summarising, call `set_feed_items_read` with `read: true` and up to 100
explicit entry IDs per call. The client chooses the IDs. The server cannot
verify what the assistant included in its summary. Entries arriving later remain
unread unless specifically selected. Use `read: false` with the same IDs to undo
the update before the entries expire.

## Find and save stories

> Search my feeds for Norwegian energy news, including stories I’ve already
> read. Show me the most relevant articles and save the ones I pick.

Use `list_feeds` to find subscription IDs, folders and visible counts. Raw
subscription URLs are omitted. `search_feed_items` matches words in stored
titles and summaries or publisher topics. It includes read and unread entries by
default, respects hide rules and uses the same `feed`, `status`, `date`,
`timeZone` and `cursor` filters as `list_feed_items`.

With `feeds-read feed-save`, `save_feed_item` accepts one feed entry ID and adds
a new link to Read later with its source. Normal metadata processing applies.
Existing bookmarks (including Trash) and feed read status stay unchanged.
Without `read`, the response omits bookmark IDs and whether the link already
existed. Add `feed-status` to also mark selected stories read.

## Review and organise the library

> Summarise my library and suggest tags for the bookmarks I select. Show likely
> duplicates among my imports before changing anything.

- `library_statistics` counts active bookmarks, including unread, starred,
  imported, untagged, saved copies and unavailable captures. It includes the ten
  most common domains and tags. Recent counts use current save and read
  timestamps over 30 days. They do not track individual reading sessions.
- `review_duplicate_links` returns 25 candidate pairs per page, with details
  keyed by bookmark IDs. Use `importsOnly: true` to compare imports only. It
  checks saved URLs plus previously recorded capture destinations and publisher
  canonical URLs. Tracking parameters, HTTP versus HTTPS and a trailing slash
  can match. Other query parameters and fragments are kept. Public redirects and
  publisher hints can be misleading. No live checks, automatic merges or
  deletions occur.
- With `read organize`, `update_bookmark_tags` takes up to 100 explicit bookmark
  `ids`, an `action` of `add` or `remove`, and comma-separated `tags`. It
  preserves unrelated tags and skips trashed, unchanged and over-limit
  bookmarks. Each bookmark can have up to 20 tags of 40 characters each.

The new write permissions are unchecked by default. Reconnect to grant them.

## Work with collections

> Show my collections and suggest where to file my unfiled bookmarks. Wait
> for my approval before creating collections or moving bookmarks.

With `read`, call `list_collections` to see the tree in the same order as
the Library. Each page contains up to 100 collections with IDs, paths, parent
IDs and icons. Start at `page: 1` and continue while `hasNext` is true.
`search_bookmarks` and `list_read_later` accept a `collection` ID for direct
members, or `"unfiled"`. Omit it to search across collections. Both tools and
`get_bookmark` return `collection_id`, which is null for unfiled bookmarks.

To change collections, reconnect with `read collections` and approve the new
permission. Existing tag permissions stay limited to tags.

- `create_collection` takes a name and optional icon and parent ID.
- `update_collection` takes an ID and only the fields to change. Set `parent`
  to null to move to the top level, or `icon` to an empty string to clear it.
- `reorder_collection` moves `id` before a sibling's ID in `before`. Pass
  `before: null` to move it to the end. Descendants stay with their parent.
- `move_bookmarks` takes up to 100 explicit bookmark `ids` and a destination
  `collection` ID or `"unfiled"`. Tags, pins and read status stay unchanged.
- `delete_collection` accepts only an empty collection. Nested collections
  and bookmarks, including those in Trash, prevent removal.

## Review imported links

> Show me up to 25 imported bookmarks with recorded 404 or 410 errors. Include
> the title, URL and last check date. Group them by domain and wait for me to
> choose which ones to move to Trash.

`review_broken_links` with `importsOnly: true` uses recorded import provenance.
Older bookmarks without provenance appear only in the unfiltered review. The
latest metadata or article check must have failed with HTTP 404 or 410. This is
historical evidence. The site may have recovered. No live scan runs. Bookmarks
with a star, saved version, highlight, note or pending job are excluded.
Timeouts, blocked requests and server errors do not qualify.

With `cleanup`, the client can pass up to 25 selected review values to
`trash_broken_links`. Bookmarkable checks eligibility again and skips changed
bookmarks. Use `nextCursor` as `cursor` for the next batch. The assistant is
instructed to ask first, but permission applies for the whole connection. Enable
write confirmation in the client if you want enforcement per call.

Use `restore_bookmark` with the returned ID or restore manually in **Trash**.
Cleanup access can restore any recoverable bookmark. Items expire after 24 hours
and emptying Trash removes them sooner. MCP has no permanent delete tool.

## Review private project links

> Find potentially private links from old projects. Group candidates by host,
> show each title, saved date and reason, and wait for me to choose individual
> bookmarks. Leave uncertain matches alone.

With `read`, `review_private_links` considers internal addresses, configured
company domains, cloud consoles, project sites, possible credentials and the
latest recorded 401 or 403. It makes no network requests. Confidence describes
the signal. Public repositories, shared pages and sites blocking automated
requests can match. A missing match does not prove a link is public.

Optionally set `MCP_PRIVATE_DOMAINS=company.example,client.example` and restart.
Use bare hostnames. Each entry includes subdomains and applies to all accounts.
The assistant cannot add domains through this tool.

The review returns the host, a title when available and safe to display, saved
date, bookmark ID, reasons and confidence. It omits URL paths, query strings,
fragments and credentials. Other library tools granted by `read` can still
return full URLs. Use `importsOnly: true` to restrict the scan to known imports.
Follow `nextCursor` until null, even after an empty batch. Each call examines up
to 250 eligible bookmarks and returns up to 25 matches.

To move a link, request `read private-cleanup` and select the separate checkbox.
The existing `cleanup` scope does not grant this action. `trash_private_link`
accepts one review value, rechecks the bookmark and skips changes. Both tools
exclude stars, saved versions, notes, highlights and pending jobs. Require
per-call confirmation in the client to enforce individual approval. The
connection otherwise permits repeated calls. Restore manually in **Trash**
within 24 hours, before emptying it.

## Other tools

- `search_bookmarks` searches text and filters by view, tags and host.
  `list_read_later` shows the queue. Both return `nextCursor`. For an exact
  total, request `includeCount: true` on the first call. Feed, bookmark and
  broken-link listings still accept page numbers starting at 1. Prefer cursors
  and omit `page` when continuing. A cursor follows the last result in sort
  order, so newer entries above that point wait for the next run. It does not
  freeze the data if entries change during a run.
- `get_bookmark` returns notes and already saved text in chunks. Follow
  `nextOffset` until it is null. This tool never fetches an article.
- `list_highlights`, `list_tags` and `list_feed_items` read stored content
  without changing reading state.
- With `save`, `save_bookmark` adds a link to Read later with an optional title
  and comma-separated tags. An optional `collection` ID files the new link.
  Normal metadata processing applies. Existing
  bookmarks keep their current state.
