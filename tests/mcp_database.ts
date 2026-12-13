import { handleMcp } from "../src/lib/server/mcp.ts";
import { subscribeToFeed } from "../src/lib/server/feeds.ts";
import { feedDay } from "../src/lib/server/feed-day.ts";
import { z } from "zod";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { env } from "node:process";
import { database } from "../src/lib/server/db.ts";
import { libraryQuery, withLibrary } from "../src/lib/server/library-db.ts";
import {
  changeBookmarkLifecycle,
  saveBookmark,
  setStarred,
} from "../src/lib/server/bookmarks.ts";
import { reviewGone, trashReviewed } from "../src/lib/server/mcp-cleanup.ts";
import { secretToken, tokenHash } from "../src/lib/server/accounts.ts";
import {
  authenticateMcp,
  authorization,
  connections,
  exchangeCode,
  issueCode,
  revokeConnection,
} from "../src/lib/server/mcp-auth.ts";

const db = database();
const first = randomUUID(), second = randomUUID();
try {
  await db.query(
    "INSERT INTO app_users (id,name,role) VALUES ($1,'MCP A','member'), ($2,'MCP B','member')",
    [first, second],
  );
  const { rows: [session] } = await db.query<{ id: string }>(
    "INSERT INTO app_sessions (token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour') RETURNING id",
    [tokenHash(secretToken()), first],
  );
  const uri = "https://client.example/callback",
    resource = "https://library.example/mcp";
  env.MCP_CLIENTS = JSON.stringify({ demo: uri });
  const verifier = secretToken();
  const url = new URL("https://library.example/oauth/authorize");
  const client = { client_id: "demo", redirect_uri: uri, resource };
  url.search = new URLSearchParams({
    ...client,
    response_type: "code",
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    scope: "read cleanup",
  }).toString();
  const grant = authorization(url);
  assert.ok(grant);
  const selection = new FormData();
  selection.set("save", "on");
  selection.set("feed-status", "on");
  const code = await issueCode(session.id, grant, selection);
  const params = new URLSearchParams({
    ...client,
    code,
    grant_type: "authorization_code",
    code_verifier: secretToken(),
  });
  assert.equal(await exchangeCode(params, resource), undefined);
  params.set("code_verifier", verifier);
  const exchanges = await Promise.all([
    exchangeCode(params, resource),
    exchangeCode(params, resource),
  ]);
  assert.equal(exchanges.filter(Boolean).length, 1);
  const token = exchanges[0] ?? exchanges[1];
  assert.ok(token);
  assert.equal(await exchangeCode(params, resource), undefined);
  const header = "Bearer " + token.access_token;
  assert.equal(await authenticateMcp(header, resource + "/other"), undefined);
  const [connection] = await connections(first);
  await revokeConnection(second, connection.id);
  assert.deepEqual(await authenticateMcp(header, resource), {
    user: first,
    permissions: ["read"],
  });
  await revokeConnection(first, connection.id);
  assert.equal(await authenticateMcp(header, resource), undefined);

  selection.set("cleanup", "on");
  const connect = async () => {
    params.set("code", await issueCode(session.id, grant, selection));
    const result = await exchangeCode(params, resource);
    assert.ok(result);
    assert.equal(result.scope, "read cleanup");
    return "Bearer " + result.access_token;
  };
  const access = await connect();
  delete env.MCP_CLIENTS;
  assert.equal(await authenticateMcp(access, resource), undefined);
  env.MCP_CLIENTS = JSON.stringify({ demo: uri });
  await db.query("UPDATE app_users SET disabled_at=now() WHERE id=$1", [first]);
  assert.equal(await authenticateMcp(access, resource), undefined);
  await db.query("UPDATE app_users SET disabled_at=NULL WHERE id=$1", [first]);
  assert.deepEqual((await authenticateMcp(access, resource))?.permissions, [
    "read",
    "cleanup",
  ]);
  await db.query("UPDATE mcp_grants SET expires_at=now() WHERE session_id=$1", [
    session.id,
  ]);
  assert.equal(await authenticateMcp(access, resource), undefined);
  const signedOut = await connect();
  await db.query("DELETE FROM app_sessions WHERE id=$1", [session.id]);
  assert.equal(await authenticateMcp(signedOut, resource), undefined);

  const feedTool = async (user: string, name: string, args: object) => {
    const version = "2026-07-28";
    const response = await handleMcp(
      new Request(resource, {
        method: "POST",
        headers: {
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
          "MCP-Protocol-Version": version,
          "Mcp-Method": "tools/call",
          "Mcp-Name": name,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name,
            arguments: args,
            _meta: {
              "io.modelcontextprotocol/protocolVersion": version,
              "io.modelcontextprotocol/clientCapabilities": {},
            },
          },
        }),
      }),
      user,
      ["read", "feed-status"],
    );
    const reply = z.object({
      result: z.object({
        content: z.array(z.object({ text: z.string() })),
        isError: z.boolean().optional(),
      }),
    }).parse(await response.json());
    assert.ok(!reply.result.isError, reply.result.content[0].text);
    return reply.result.content[0].text;
  };
  const feed = await withLibrary(
    first,
    () => subscribeToFeed("https://example.org/news.xml"),
  );
  const timeZone = "Europe/Oslo";
  const { start } = feedDay(timeZone);
  const insert = async (title: string, when: Date) => {
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO feed_items(feed_id,title,summary,item_key,url_digest,url,published_at,reader_text)
    VALUES($1,$2,'short',decode(md5($2),'hex'),decode(md5($2),'hex'),'https://example.org/'||md5($2),$3,'full text') RETURNING id`,
      [feed, title, when],
    );
    return rows[0].id;
  };
  const yesterday = await insert("Yesterday", new Date(start.getTime() - 1));
  const story = await insert("Midnight", start);
  const today = { date: "today", timeZone };
  const digest = await feedTool(first, "list_feed_items", today);
  assert.ok(digest.includes(story) && !digest.includes(yesterday));
  assert.match(
    await feedTool(first, "get_feed_item", { id: story }),
    /full text/,
  );
  const later = await insert("Later", start);
  const mark = { ids: [story], read: true };
  assert.match(
    await feedTool(second, "set_feed_items_read", mark),
    /"skipped":1/,
  );
  assert.ok(
    (await feedTool(first, "set_feed_items_read", mark)).includes(story),
  );
  const unread = await feedTool(first, "list_feed_items", today);
  assert.ok(unread.includes(later) && !unread.includes(story));
  await feedTool(first, "set_feed_items_read", { ...mark, read: false });
  assert.ok((await feedTool(first, "list_feed_items", today)).includes(story));

  await withLibrary(first, async () => {
    async function failure(code: string) {
      const { id } = await saveBookmark({
        url: "https://example.org/" + randomUUID(),
      });
      await libraryQuery(
        "UPDATE jobs SET state='failed',finished_at=now(),error_code=$2 WHERE bookmark_id=$1 AND type='bookmark_metadata'",
        [id, code],
      );
      return id;
    }
    const missing = await failure("http_404");
    const changed = await failure("http_410");
    const starred = await failure("http_404");
    const noted = await failure("http_404");
    const highlighted = await failure("http_404");
    await libraryQuery("UPDATE bookmarks SET added_via='import' WHERE id=$1", [
      missing,
    ]);
    await setStarred(starred, true);
    await libraryQuery("UPDATE bookmarks SET notes='Keep' WHERE id=$1", [
      noted,
    ]);
    await libraryQuery(
      "INSERT INTO bookmark_highlights(bookmark_id, quote) VALUES ($1,'Keep')",
      [highlighted],
    );
    for (
      const code of ["http_403", "timeout", "http_500", "robots_disallowed"]
    ) await failure(code);
    const review = await reviewGone(false, 1);
    assert.equal(review.items.length, 2);
    assert.deepEqual((await reviewGone(true, 1)).items.map((i) => i.id), [
      missing,
    ]);
    const selected = review.items.map((i) => i.review);
    await withLibrary(second, async () => {
      assert.equal((await reviewGone(false, 1)).items.length, 0);
      assert.equal((await trashReviewed(selected)).moved.length, 0);
    });
    await libraryQuery("UPDATE bookmarks SET title='Edited' WHERE id=$1", [
      changed,
    ]);
    const result = await trashReviewed(selected);
    assert.deepEqual(result.moved.map((i) => i.id), [missing]);
    assert.equal(result.skipped, 1);
    assert.ok(await changeBookmarkLifecycle(missing, "restore"));
    assert.equal((await trashReviewed(selected)).moved.length, 0);
  });
} finally {
  await db.query("DELETE FROM app_users WHERE id IN ($1,$2)", [first, second]);
  await db.end();
}
