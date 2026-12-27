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
  registerMcpClient,
  restrictConnection,
  revokeConnection,
} from "../src/lib/server/mcp-auth.ts";

const db = database();
const first = randomUUID(),
  second = randomUUID();
try {
  await db.query(
    "INSERT INTO app_users (id,name,role) VALUES ($1,'MCP A','member'), ($2,'MCP B','member')",
    [first, second],
  );
  const {
    rows: [session],
  } = await db.query<{ id: string }>(
    "INSERT INTO app_sessions (token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour') RETURNING id",
    [tokenHash(secretToken()), first],
  );
  const uri = "https://client.example/callback",
    resource = "https://library.example/mcp";
  delete env.MCP_ENABLED;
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
  assert.deepEqual(await connections(first), []);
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

  env.MCP_ENABLED = "true";
  const registration = registerMcpClient({ redirect_uris: [uri] });
  assert.ok(registration);
  const dynamic = new URL(url);
  dynamic.searchParams.set("client_id", registration.client_id);
  const request = authorization(dynamic);
  assert.ok(request);
  const exchange = new URLSearchParams(params);
  exchange.set("client_id", registration.client_id);
  exchange.set("code", await issueCode(session.id, request, selection));
  delete env.MCP_ENABLED;
  assert.equal(await exchangeCode(exchange, resource), undefined);
  env.MCP_ENABLED = "true";
  const dynamicToken = await exchangeCode(exchange, resource);
  assert.ok(dynamicToken);
  const bearer = "Bearer " + dynamicToken.access_token;
  assert.equal((await authenticateMcp(bearer, resource))?.user, first);
  assert.equal((await connections(first))[0].origin, new URL(uri).origin);
  assert.deepEqual(await connections(second), []);
  delete env.MCP_ENABLED;
  assert.equal(await authenticateMcp(bearer, resource), undefined);
  await revokeConnection(first, (await connections(first))[0].id);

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
  url.searchParams.set("scope", "feeds-read feed-status");
  const feedGrant = authorization(url);
  assert.ok(feedGrant);
  params.set("code", await issueCode(session.id, feedGrant, selection));
  const feedToken = await exchangeCode(params, resource);
  assert.ok(feedToken);
  assert.equal(feedToken.scope, "feeds-read feed-status");
  assert.deepEqual(
    (await authenticateMcp("Bearer " + feedToken.access_token, resource))
      ?.permissions,
    ["feeds-read", "feed-status"],
  );
  const [feedConnection] = await connections(first);
  const reduce = (user: string, permissions: string[]) =>
    restrictConnection(
      user,
      feedConnection.id,
      feedConnection.scope,
      permissions,
    );
  assert.equal(await reduce(second, ["feeds-read"]), false);
  assert.equal(await reduce(first, ["feed-status"]), false);
  assert.equal(await reduce(first, ["feeds-read", "feed-save"]), false);
  assert.equal(await reduce(first, ["feeds-read"]), true);
  assert.equal(await reduce(first, ["feeds-read", "feed-status"]), false);
  assert.deepEqual(
    (await authenticateMcp("Bearer " + feedToken.access_token, resource))
      ?.permissions,
    ["feeds-read"],
  );
  selection.set("read", "on");
  selection.set("feeds-read", "on");
  url.searchParams.set("scope", "read feeds-read organize feed-save");
  const expanded = authorization(url);
  assert.ok(expanded);
  for (const expected of [
    "read feeds-read",
    "read feeds-read organize feed-save",
  ]) {
    params.set("code", await issueCode(session.id, expanded, selection));
    const exchanged = await exchangeCode(params, resource);
    assert.equal(exchanged?.scope, expected);
    selection.set("organize", "on");
    selection.set("feed-save", "on");
  }
  const signedOut = await connect();
  await db.query("DELETE FROM app_sessions WHERE id=$1", [session.id]);
  assert.equal(await authenticateMcp(signedOut, resource), undefined);

  const callTool = async (
    user: string,
    name: string,
    args: object,
    permissions = ["feeds-read", "feed-status"],
    expectError = false,
  ) => {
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
      permissions,
    );
    const reply = z
      .object({
        result: z.object({
          content: z.array(z.object({ text: z.string() })),
          isError: z.boolean().optional(),
        }),
      })
      .parse(await response.json());
    assert.equal(
      Boolean(reply.result.isError),
      expectError,
      reply.result.content[0].text,
    );
    return reply.result.content[0].text;
  };
  const feed = await withLibrary(first, () =>
    subscribeToFeed("https://example.org/news.xml"),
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
  const digest = await callTool(first, "list_feed_items", today);
  assert.ok(digest.includes(story) && !digest.includes(yesterday));
  assert.match(
    await callTool(first, "get_feed_item", { id: story }),
    /full text/,
  );
  const later = await insert("Later", start);
  const mark = { ids: [story], read: true };
  assert.match(
    await callTool(second, "set_feed_items_read", mark),
    /"skipped":1/,
  );
  assert.ok(
    (await callTool(first, "set_feed_items_read", mark)).includes(story),
  );
  const unread = await callTool(first, "list_feed_items", today);
  assert.ok(unread.includes(later) && !unread.includes(story));
  await callTool(first, "set_feed_items_read", { ...mark, read: false });
  assert.ok((await callTool(first, "list_feed_items", today)).includes(story));

  const pageResult = z.object({
    items: z.array(z.object({ id: z.uuid() })),
    nextCursor: z
      .object({
        at: z.string(),
        id: z.uuid(),
        rank: z.number().optional(),
      })
      .nullable(),
    matchingCount: z.number().optional(),
  });
  const list = async (name: string, args: object) =>
    pageResult.parse(
      JSON.parse(await callTool(first, name, args, ["read", "feeds-read"])),
    );
  const stories = [story, later];
  for (let i = 0; i < 32; i++) stories.push(await insert("Tie " + i, start));
  await db.query(
    "UPDATE feed_items SET published_at=published_at+interval '1 microsecond' WHERE feed_id=$1 AND id<>$2",
    [feed, yesterday],
  );
  const front = await list("list_feed_items", today);
  assert.equal(front.items.length, 30);
  assert.ok(front.nextCursor);
  await insert("Incoming", new Date(start.getTime() + 1000));
  await callTool(first, "set_feed_items_read", {
    ids: front.items.slice(0, 2).map((i) => i.id),
    read: true,
  });
  const rest = await list("list_feed_items", {
    ...today,
    cursor: front.nextCursor,
  });
  assert.equal(rest.nextCursor, null);
  assert.deepEqual(
    [...front.items, ...rest.items].map((i) => i.id).sort(),
    stories.sort(),
  );
  await db.query(
    "UPDATE feed_items SET reader_text=repeat('🌍',12000)||'end' WHERE id=$1",
    [story],
  );
  assert.match(
    await callTool(first, "get_feed_item", { id: story }),
    /"nextOffset":12000/,
  );
  assert.deepEqual(
    JSON.parse(
      await callTool(first, "get_feed_item", { id: story, offset: 12000 }),
    ),
    { id: story, text: "end", nextOffset: null },
  );
  assert.deepEqual(
    pageResult.parse(
      JSON.parse(
        await callTool(second, "list_feed_items", { ...today, status: "all" }),
      ),
    ).items,
    [],
  );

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
    for (const code of ["http_403", "timeout", "http_500", "robots_disallowed"])
      await failure(code);
    const review = await reviewGone(false, 1);
    assert.equal(review.items.length, 2);
    assert.deepEqual(
      (await reviewGone(true, 1)).items.map((i) => i.id),
      [missing],
    );
    const selected = review.items.map((i) => i.review);
    await withLibrary(second, async () => {
      assert.equal((await reviewGone(false, 1)).items.length, 0);
      assert.equal((await trashReviewed(selected)).moved.length, 0);
    });
    await libraryQuery("UPDATE bookmarks SET title='Edited' WHERE id=$1", [
      changed,
    ]);
    const result = await trashReviewed(selected);
    assert.deepEqual(
      result.moved.map((i) => i.id),
      [missing],
    );
    assert.equal(result.skipped, 1);
    assert.ok(await changeBookmarkLifecycle(missing, "restore"));
    assert.equal((await trashReviewed(selected)).moved.length, 0);
    for (let i = 0; i < 27; i++) await failure("http_404");
    const links = await list("review_broken_links", {});
    assert.ok(links.nextCursor);
    const more = await list("review_broken_links", {
      cursor: links.nextCursor,
    });
    assert.ok(more.items.length > 0);
    assert.ok(more.items.every((i) => !links.items.some((l) => l.id === i.id)));
    await libraryQuery(
      "UPDATE bookmarks SET title='Bookmarkable test',saved_at=now()",
    );
    for (const name of ["search_bookmarks", "list_read_later"]) {
      const filters =
        name === "search_bookmarks" ? { query: "Bookmarkable" } : {};
      const page = await list(name, { ...filters, includeCount: true });
      assert.ok(page.nextCursor);
      const next = await list(name, { ...filters, cursor: page.nextCursor });
      assert.equal(next.matchingCount, undefined);
      assert.equal(next.nextCursor, null);
      assert.equal(page.items.length + next.items.length, page.matchingCount);
      assert.equal(
        new Set([...page.items, ...next.items].map((i) => i.id)).size,
        page.matchingCount,
      );
    }
  });

  await withLibrary(first, async () => {
    env.MCP_PRIVATE_DOMAINS = "corp.example";
    const add = async (path: string) => {
      const { id } = await saveBookmark({
        url: "https://work.corp.example/" + path,
      });
      await libraryQuery(
        "UPDATE bookmarks SET added_via='import' WHERE id=$1",
        [id],
      );
      await libraryQuery(
        "UPDATE jobs SET state='failed',finished_at=now(),error_code='timeout' WHERE bookmark_id=$1",
        [id],
      );
      return id;
    };
    const chosen = await add("sensitive?access_token=SECRET");
    const other = await add("other");
    const protectedId = await add("protected");
    await setStarred(protectedId, true);
    const permissions = ["read", "private-cleanup"];
    const review = async (cursor?: object) => {
      const raw = await callTool(
        first,
        "review_private_links",
        {
          importsOnly: true,
          cursor,
        },
        ["read"],
      );
      assert.doesNotMatch(raw, /SECRET|access_token|sensitive/);
      return z
        .object({
          items: z.array(z.object({ review: z.string(), id: z.uuid() })),
          nextCursor: z.object({ at: z.string(), id: z.uuid() }).nullable(),
        })
        .parse(JSON.parse(raw));
    };
    const move = async (user: string, review: string) =>
      JSON.parse(
        await callTool(user, "trash_private_link", { review }, permissions),
      );
    const batch = await review();
    assert.equal(batch.items.length, 2);
    const selected = batch.items.find((i) => i.id === chosen);
    const changed = batch.items.find((i) => i.id === other);
    assert.ok(selected && changed);
    assert.deepEqual(await move(second, selected.review), { moved: false });
    const moved = await move(first, selected.review);
    assert.equal(moved.id, chosen);
    assert.doesNotMatch(JSON.stringify(moved), /SECRET/);
    assert.deepEqual(await move(first, selected.review), { moved: false });
    assert.deepEqual(
      (await review()).items.map((i) => i.id),
      [other],
    );
    await libraryQuery("UPDATE bookmarks SET title='Changed' WHERE id=$1", [
      other,
    ]);
    assert.deepEqual(await move(first, changed.review), { moved: false });
    assert.ok(await changeBookmarkLifecycle(chosen, "restore"));
    assert.deepEqual(await move(first, selected.review), { moved: false });
    for (let i = 0; i < 25; i++) await add("more" + i);
    const front = await review();
    assert.equal(front.items.length, 25);
    assert.ok(front.nextCursor);
    const back = await review(front.nextCursor);
    assert.equal(back.items.length, 2);
    assert.equal(back.nextCursor, null);
    assert.equal(
      new Set([...front.items, ...back.items].map((i) => i.id)).size,
      27,
    );
    delete env.MCP_PRIVATE_DOMAINS;
  });

  const feedAccess = ["feeds-read", "feed-save"];
  const organize = ["read", "organize"];
  const library = ["read"];
  const discovery = await callTool(first, "list_feeds", {}, feedAccess);
  assert.ok(discovery.includes(feed));
  assert.doesNotMatch(discovery, /news\.xml/);
  assert.deepEqual(
    JSON.parse(await callTool(second, "list_feeds", {}, feedAccess)),
    { folders: [], feeds: [] },
  );
  await withLibrary(first, async () => {
    await libraryQuery(
      "UPDATE feed_items SET topics=ARRAY['Project news'],summary='Raspberry pie',read_at=now() WHERE id=$1",
      [story],
    );
    await libraryQuery(
      "INSERT INTO feed_hide_rules(name,terms) VALUES ('test',ARRAY['yesterday'])",
    );
  });
  for (const query of ["midnight", "project NEWS", "raspberry"]) {
    const args = { query, feed, ...today };
    const search = await list("search_feed_items", args);
    assert.deepEqual(
      search.items.map((i) => i.id),
      [story],
    );
    assert.deepEqual(
      (await list("search_feed_items", { ...args, status: "unread" })).items,
      [],
    );
    assert.doesNotMatch(
      await callTool(second, "search_feed_items", args, feedAccess),
      new RegExp(story),
    );
  }
  assert.deepEqual(
    (await list("search_feed_items", { query: "Yesterday" })).items,
    [],
  );
  assert.match(
    await callTool(second, "save_feed_item", { id: story }, feedAccess, true),
    /unavailable/i,
  );
  const saved = await callTool(
    first,
    "save_feed_item",
    { id: story },
    feedAccess,
  );
  assert.equal(
    saved,
    await callTool(first, "save_feed_item", { id: story }, feedAccess),
  );
  assert.doesNotMatch(saved, /"id"|trashed|created/);
  await withLibrary(first, async () => {
    const { rows } = await libraryQuery(
      `SELECT b.read_at,b.added_via,b.added_feed_title,i.read_at AS feed_read
      FROM bookmarks b JOIN feed_items i ON i.url=b.url WHERE i.id=$1`,
      [story],
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].read_at, null);
    assert.ok(rows[0].feed_read);
    assert.equal(rows[0].added_via, "feed");
    assert.equal(rows[0].added_feed_title, "example.org");
  });

  await withLibrary(second, async () => {
    const stats = async () =>
      JSON.parse(await callTool(second, "library_statistics", {}, library));
    assert.equal((await stats()).total, 0);
    const a = await saveBookmark({
      url: "https://example.org/story?id=1",
      tags: ["keep"],
      readLater: false,
    });
    const b = await saveBookmark({
      url: "http://example.org/story/?id=1&utm_medium=mail",
    });
    const c = await saveBookmark({ url: "https://example.org/story?id=2" });
    const d = await saveBookmark({ url: "https://short.example/abc" });
    const trashed = await saveBookmark({
      url: "https://example.org/story?id=1&gclid=test",
    });
    assert.ok(await changeBookmarkLifecycle(trashed.id, "trash"));
    await libraryQuery(
      "UPDATE bookmarks SET added_via='import' WHERE id=ANY($1::uuid[])",
      [[a.id, b.id]],
    );
    await libraryQuery(
      `INSERT INTO bookmark_versions(bookmark_id,version,title,article_html,metadata)
      VALUES($1,1,'Saved','<p>Saved</p>','{"capturedUrl":"https://example.org/story?id=2"}')`,
      [d.id],
    );
    await libraryQuery(
      "UPDATE bookmarks SET latest_version=1,capture_state='ready' WHERE id=$1",
      [d.id],
    );
    const duplicates = JSON.parse(
      await callTool(second, "review_duplicate_links", {}, library),
    );
    assert.deepEqual(
      duplicates.pairs.map((pair: { first: string; second: string }) => [
        pair.first,
        pair.second,
      ]),
      [
        [a.id, b.id],
        [c.id, d.id],
      ],
    );
    assert.equal(duplicates.bookmarks.length, 4);
    assert.deepEqual(
      JSON.parse(
        await callTool(
          second,
          "review_duplicate_links",
          { importsOnly: true },
          library,
        ),
      ).pairs,
      [duplicates.pairs[0]],
    );
    const tags = {
      ids: [a.id, a.id, trashed.id],
      action: "add",
      tags: "Tech, Tech",
    };
    assert.deepEqual(
      JSON.parse(await callTool(first, "update_bookmark_tags", tags, organize)),
      { updated: 0, skipped: 2 },
    );
    assert.deepEqual(
      JSON.parse(
        await callTool(second, "update_bookmark_tags", tags, organize),
      ),
      { updated: 1, skipped: 1 },
    );
    const tooMany = Array.from({ length: 20 }, (_, i) => "t" + i).join(",");
    assert.deepEqual(
      JSON.parse(
        await callTool(
          second,
          "update_bookmark_tags",
          {
            ...tags,
            tags: tooMany,
          },
          organize,
        ),
      ),
      { updated: 0, skipped: 2 },
    );
    const report = await stats();
    assert.equal(report.total, 4);
    assert.equal(report.unread, 3);
    assert.equal(report.imported, 2);
    assert.equal(report.saved_copies, 1);
    assert.deepEqual(report.top_domains[0], {
      domain: "example.org",
      count: 3,
    });
    assert.deepEqual(report.top_tags, [
      { tag: "keep", count: 1 },
      {
        tag: "tech",
        count: 1,
      },
    ]);
    await callTool(
      second,
      "update_bookmark_tags",
      {
        ...tags,
        action: "remove",
      },
      organize,
    );
    assert.deepEqual((await stats()).top_tags, [{ tag: "keep", count: 1 }]);
  });

  const manage = ["read", "collections"];
  const save = ["read", "save"];
  const created = z.object({ id: z.uuid() });
  const create = async (name: string, parent?: string) =>
    created.parse(
      JSON.parse(
        await callTool(
          first,
          "create_collection",
          { name, parent, icon: "📚" },
          manage,
        ),
      ),
    ).id;
  const catalog = async (user = first) =>
    z
      .object({
        collections: z.array(
          z.object({
            id: z.uuid(),
            name: z.string(),
            icon: z.string(),
            path: z.array(z.string()),
          }),
        ),
        hasNext: z.boolean(),
      })
      .parse(JSON.parse(await callTool(user, "list_collections", {}, library)));
  const books = await create("Books");
  const travel = await create("Travel");
  const guides = await create("Guides", travel);
  await callTool(
    first,
    "update_collection",
    { id: guides, name: "Maps" },
    manage,
  );
  await callTool(
    first,
    "update_collection",
    { id: travel, parent: guides },
    manage,
    true,
  );
  await callTool(
    first,
    "reorder_collection",
    { id: travel, before: guides },
    manage,
    true,
  );
  await callTool(
    first,
    "reorder_collection",
    { id: travel, before: books },
    manage,
  );
  const ordered = await catalog();
  assert.deepEqual(
    ordered.collections.map((c) => c.id),
    [travel, guides, books],
  );
  assert.equal(ordered.collections[1].icon, "📚");
  assert.deepEqual(ordered.collections[1].path, ["Travel", "Maps"]);
  assert.deepEqual((await catalog(second)).collections, []);
  await callTool(
    second,
    "update_collection",
    { id: travel, name: "Other" },
    manage,
    true,
  );
  await callTool(
    second,
    "reorder_collection",
    { id: books, before: null },
    manage,
    true,
  );
  await callTool(first, "delete_collection", { id: travel }, manage, true);
  const link = "https://example.org/collection-test";
  const filed = created.parse(
    JSON.parse(
      await callTool(
        first,
        "save_bookmark",
        { url: link, collection: guides },
        save,
      ),
    ),
  );
  await callTool(
    first,
    "save_bookmark",
    { url: link, collection: books },
    save,
  );
  await callTool(
    second,
    "save_bookmark",
    { url: link, collection: guides },
    save,
    true,
  );
  const matches = async (user: string, tool: string, collection?: string) =>
    z
      .object({
        items: z.array(
          z.object({ id: z.uuid(), collection_id: z.uuid().nullable() }),
        ),
        matchingCount: z.number(),
      })
      .parse(
        JSON.parse(
          await callTool(
            user,
            tool,
            { collection, includeCount: true },
            library,
          ),
        ),
      );
  for (const tool of ["list_read_later", "search_bookmarks"]) {
    const found = await matches(first, tool, guides);
    assert.deepEqual(found.items, [{ id: filed.id, collection_id: guides }]);
    assert.equal(found.matchingCount, 1);
    assert.equal((await matches(first, tool, travel)).matchingCount, 0);
    assert.equal((await matches(second, tool, guides)).matchingCount, 0);
  }
  assert.equal((await matches(second, "search_bookmarks")).matchingCount, 4);
  const details = async () =>
    z
      .object({ collection_id: z.uuid().nullable() })
      .parse(
        JSON.parse(
          await callTool(first, "get_bookmark", { id: filed.id }, library),
        ),
      );
  await callTool(first, "delete_collection", { id: guides }, manage, true);
  await callTool(
    second,
    "move_bookmarks",
    { ids: [filed.id], collection: "unfiled" },
    manage,
    true,
  );
  assert.equal((await details()).collection_id, guides);
  await callTool(
    first,
    "move_bookmarks",
    { ids: [filed.id, filed.id], collection: books },
    manage,
  );
  assert.equal((await details()).collection_id, books);
  await callTool(
    first,
    "move_bookmarks",
    { ids: [filed.id], collection: "unfiled" },
    manage,
  );
  assert.equal((await details()).collection_id, null);
  assert.ok(
    (await matches(first, "search_bookmarks", "unfiled")).items.some(
      (item) => item.id === filed.id,
    ),
  );
  await callTool(
    first,
    "update_collection",
    { id: guides, parent: null },
    manage,
  );
  await callTool(first, "delete_collection", { id: travel }, manage);
  assert.deepEqual(
    (await catalog()).collections.map((c) => c.id),
    [books, guides],
  );
} finally {
  await db.query("DELETE FROM app_users WHERE id IN ($1,$2)", [first, second]);
  await db.end();
}
