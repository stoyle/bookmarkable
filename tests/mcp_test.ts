import assert from "node:assert/strict";
import { test } from "node:test";
import { env } from "node:process";
import {
  authorization,
  consentProof,
  matchesConsent,
  mcpClients,
} from "../src/lib/server/mcp-auth.ts";
import { handleMcp } from "../src/lib/server/mcp.ts";

test("MCP requires configured clients, exact redirect, audience and S256", () => {
  const before = env.MCP_CLIENTS;
  try {
    delete env.MCP_CLIENTS;
    assert.equal(mcpClients(), undefined);
    const callback = "https://app.example/callback";
    env.MCP_CLIENTS = JSON.stringify({ demo: callback });
    const url = new URL("https://library.example/oauth/authorize");
    url.search = new URLSearchParams({
      client_id: "demo",
      redirect_uri: callback,
      resource: "https://library.example/mcp",
      response_type: "code",
      code_challenge_method: "S256",
      code_challenge: "x".repeat(43),
    }).toString();
    for (
      const scopes of [
        "feeds-read",
        "feeds-read feed-status",
        "read feeds-read cleanup feed-status",
      ]
    ) {
      url.searchParams.set("scope", scopes);
      assert.deepEqual(authorization(url)?.requested, scopes.split(" "));
    }
    for (
      const scopes of [
        "read feed-status",
        "feeds-read save",
        "feeds-read cleanup",
        "feed-status",
      ]
    ) {
      url.searchParams.set("scope", scopes);
      assert.equal(authorization(url), undefined);
    }
    url.searchParams.delete("scope");
    const grant = authorization(url);
    assert.ok(grant);
    assert.deepEqual(grant.requested, ["read"]);
    const proof = consentProof("session", grant);
    assert.ok(matchesConsent(proof, proof));
    assert.ok(!matchesConsent(null, proof));
    assert.ok(!matchesConsent("invalid", proof));
    assert.ok(!matchesConsent(proof, consentProof("other", grant)));
    for (
      const change of [
        { state: "other" },
        { challenge: "y".repeat(43) },
        { requested: ["read", "cleanup"] },
        { client: "other" },
        { uri: callback + "/changed" },
        { resource: "https://other.example/mcp" },
      ]
    ) {
      assert.ok(
        !matchesConsent(
          proof,
          consentProof("session", { ...grant, ...change }),
        ),
      );
    }
    url.searchParams.set("scope", "read read");
    assert.equal(authorization(url), undefined);
    url.searchParams.delete("scope");
    for (
      const [key, value] of Object.entries({
        scope: "read delete",
        client_id: "unknown",
        redirect_uri: callback + "/other",
        resource: "https://other.example/mcp",
        code_challenge_method: "plain",
        code_challenge: "short",
        response_type: "token",
      })
    ) {
      const invalid = new URL(url);
      invalid.searchParams.set(key, value);
      assert.equal(authorization(invalid), undefined, key);
    }
    url.searchParams.append("scope", "read");
    url.searchParams.append("scope", "cleanup");
    assert.equal(authorization(url), undefined);
    for (const key of ["state", "code", "error", "iss"]) {
      env.MCP_CLIENTS = JSON.stringify({
        demo: callback + "?" + key + "=value",
      });
      assert.throws(mcpClients, /Invalid MCP client callback/);
    }
  } finally {
    if (before === undefined) delete env.MCP_CLIENTS;
    else env.MCP_CLIENTS = before;
  }
});

async function rpc(method: string, permissions: string[], params: object = {}) {
  const request = new Request("https://library.example/mcp", {
    method: "POST",
    headers: {
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const response = await handleMcp(request, "test", permissions);
  assert.equal(response.status, 200);
  return response.text();
}

test("tools are scoped per request and cannot be called by guessing their names", async () => {
  const readonly = await rpc("tools/list", ["read"]);
  assert.match(readonly, /review_broken_links/);
  assert.doesNotMatch(
    readonly,
    /save_bookmark|trash_broken_links|restore_bookmark/,
  );
  const save = await rpc("tools/list", ["read", "save"]);
  assert.match(save, /save_bookmark/);
  assert.doesNotMatch(save, /trash_broken_links/);
  const cleanup = await rpc("tools/list", ["read", "cleanup"]);
  assert.match(cleanup, /trash_broken_links/);
  assert.match(cleanup, /restore_bookmark/);
  assert.doesNotMatch(cleanup, /save_bookmark|empty_trash/);
  assert.match(
    await rpc("tools/call", ["read"], {
      name: "save_bookmark",
      arguments: { url: "https://example.org" },
    }),
    /not found/i,
  );
  assert.match(
    await rpc("tools/call", ["read", "cleanup"], {
      name: "trash_broken_links",
      arguments: { reviews: [] },
    }),
    /invalid/i,
  );
});

test("modern discovery and tools work without initialization, legacy clients can still initialize", async () => {
  const version = "2026-07-28";
  for (const method of ["server/discover", "tools/list", "tools/call"]) {
    const name = "list_feed_items";
    const response = await handleMcp(
      new Request("https://library.example/mcp", {
        method: "POST",
        headers: {
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
          "MCP-Protocol-Version": version,
          "Mcp-Method": method,
          ...(method === "tools/call" ? { "Mcp-Name": name } : {}),
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method,
          params: {
            _meta: {
              "io.modelcontextprotocol/protocolVersion": version,
              "io.modelcontextprotocol/clientCapabilities": {},
              "io.modelcontextprotocol/clientInfo": {
                name: "test",
                version: "1",
              },
            },
            ...(method === "tools/call"
              ? { name, arguments: { date: "today", timeZone: "invalid" } }
              : {}),
          },
        }),
      }),
      "test",
      ["feeds-read", "feed-status"],
    );
    const text = await response.text();
    assert.equal(response.status, 200, text);
    assert.match(
      text,
      method === "server/discover"
        ? /2026-07-28/
        : method === "tools/list"
        ? /set_feed_items_read/
        : /Invalid time zone/,
    );
  }
  assert.match(
    await rpc("initialize", ["read"], {
      protocolVersion: "2025-11-25",
      clientInfo: { name: "test", version: "1" },
      capabilities: {},
    }),
    /2025-11-25/,
  );
});

test("feed status permission is independent of other writes", async () => {
  const previous = ["read", "save", "cleanup"];
  assert.doesNotMatch(await rpc("tools/list", previous), /set_feed_items_read/);
  assert.match(
    await rpc("tools/call", previous, {
      name: "set_feed_items_read",
      arguments: { ids: ["00000000-0000-4000-8000-000000000001"], read: true },
    }),
    /not found/i,
  );
  const scoped = await rpc("tools/list", ["feeds-read", "feed-status"]);
  assert.match(scoped, /get_feed_item/);
  assert.doesNotMatch(scoped, /save_bookmark|trash_broken_links/);
});

test("feed and library reads are independently enforced", async () => {
  const feeds = await rpc("tools/list", ["feeds-read"]);
  assert.match(feeds, /list_feed_items/);
  assert.match(feeds, /get_feed_item/);
  assert.doesNotMatch(
    feeds,
    /bookmark|list_tags|list_highlights|list_read_later|broken_links|set_feed_items_read/,
  );
  assert.doesNotMatch(await rpc("tools/list", ["read"]), /feed_item/);
  const both = await rpc("tools/list", ["read", "feeds-read"]);
  assert.match(both, /get_feed_item/);
  assert.match(both, /get_bookmark/);
  assert.match(
    await rpc("tools/call", ["feeds-read"], {
      name: "search_bookmarks",
      arguments: {},
    }),
    /not found/i,
  );
  assert.match(
    await rpc("tools/call", ["read"], {
      name: "list_feed_items",
      arguments: {},
    }),
    /not found/i,
  );
});
