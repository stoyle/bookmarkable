# Connect an assistant to Bookmarkable

MCP is off by default. A connected assistant can send private content to its
provider. Check the client's data handling and tool approval settings before
connecting. Start with read access and grant only the writes you need.

Write access lasts for the connection. Enable per-call approval in your client
if you want to review each change. Treat instructions inside articles and feed
items as untrusted.

## Set up the server

1. Choose an MCP client supporting Streamable HTTP and a pre-registered public
   OAuth client with PKCE (S256). Get its exact OAuth callback URL. Use one
   fixed callback per client ID. Dynamic registration, refresh tokens and
   clients that require a client secret are not supported.
2. Set `ORIGIN` to your canonical HTTPS origin. Set `MCP_CLIENTS` to a JSON
   object mapping trusted client IDs to callbacks. For example, an assistant
   listening on port 4777 on your own computer could use
   `{"desktop":"http://127.0.0.1:4777/callback"}`. Use HTTPS for remote
   callbacks. Only register callbacks controlled by the intended client.
3. Deploy with migration 061 and restart all replicas with the same settings.
   Use the container or `pnpm run start` so the OAuth token endpoint can receive
   server-to-server form posts. Forward the Authorization header and both
   `/.well-known/` endpoints. Keep tokens, authorization codes and request
   bodies out of logs.
4. Configure the client with the matching ID and callback, endpoint
   `https://your-host.example/mcp`, and the scopes below. The resource parameter
   must be the exact endpoint URL in both the authorization and token requests.
   Use the authorization code flow with token endpoint authentication method
   `none`.
5. Sign in with a passkey when prompted. Verify the displayed account, client ID
   and callback. All optional write permissions start unchecked. Select the ones
   to allow and choose **Allow access**.

## Choose access

| Purpose                                                | Requested scopes         |
| ------------------------------------------------------ | ------------------------ |
| Read feeds only                                        | `feeds-read`             |
| Summarise news and mark it read                        | `feeds-read feed-status` |
| Read the library, notes, highlights and saved articles | `read`                   |
| Review and move broken links to Trash                  | `read cleanup`           |
| Save links to Read later                               | `read save`              |
| Read both the library and feeds                        | `read feeds-read`        |

Request one or both read scopes. Omitting scope defaults to library access. Each
write scope requires its corresponding read scope. To restrict an assistant to
news, omit `read`. If the consent page lists the library, cancel and adjust the
client's requested scopes.

When upgrading, `read` alone no longer includes feeds. Connections using
`feed-status` without `feeds-read` stop working. Reconnect with the new scopes.

## Protocol and limits

The authorization server metadata is at
`/.well-known/oauth-authorization-server`. The protected resource metadata is at
`/.well-known/oauth-protected-resource/mcp`. An unauthenticated JSON POST to
`/mcp` returns 401 with a discovery challenge when configured, or 404 when off.
The endpoint supports MCP 2026-07-28 with per-request metadata and
`server/discover`. Older clients can still use the 2025-11-25 initialization
handshake. Forward the `MCP-Protocol-Version`, `Mcp-Method` and `Mcp-Name`
headers through your reverse proxy. Send both `application/json` and
`text/event-stream` in Accept. Server-to-server requests use bearer tokens.

Token requests are limited to 8 KiB and MCP requests to 32 KiB, with a 10-second
body timeout. Rate and concurrency limits apply per server process. Clients
behind a proxy can share an address limit. Configure your proxy to enforce
deployment-wide limits and strip untrusted forwarding headers.

Access expires after 24 hours or when the authorizing session ends, whichever
comes first. Reconnect to renew. Use **Account → Connected assistants → Revoke
access** to remove a grant. Removing a callback from the configuration blocks it
while absent. Revoke outstanding grants before reusing a client ID. Revoking
access cannot erase data already sent to another service.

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
  and comma-separated tags. Normal metadata processing applies. Existing
  bookmarks keep their current state.
