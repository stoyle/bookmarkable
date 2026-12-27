import { JSDOM } from "jsdom";
import { z } from "zod";
import { render } from "svelte/server";
import { loadComponent } from "./svelte-component.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { env } from "node:process";
import { assistantTasks } from "../src/lib/assistant-tasks.ts";
import { assistantSetup } from "../src/lib/server/assistant-setup.ts";
import {
  approvedScopes,
  authorization,
  callbackDetails,
  consentProof,
  matchesConsent,
  mcpClients,
  registerMcpClient,
  scopes,
} from "../src/lib/server/mcp-auth.ts";
import { classifyPrivateLink } from "../src/lib/server/private-links.ts";
import { scopeChallenge } from "../src/lib/server/mcp-access.ts";
import { handleMcp } from "../src/lib/server/mcp.ts";

test("MCP consent identifies local callbacks by hostname, regardless of port", () => {
  for (const host of ["127.0.0.1", "localhost", "[::1]"]) {
    const origin = `http://${host}:63489`;
    assert.deepEqual(callbackDetails(origin + "/callback"), {
      origin,
      local: true,
    });
  }
  const origin = "https://localhost.example";
  assert.deepEqual(callbackDetails(origin + "/callback?next=127.0.0.1"), {
    origin,
    local: false,
  });
});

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
    for (const task of assistantTasks) {
      url.searchParams.set("scope", task.value);
      assert.deepEqual(
        authorization(url)?.requested,
        task.value.split(" "),
        task.label,
      );
    }
    for (const scopes of [
      "feeds-read",
      "feeds-read feed-status",
      "feeds-read feed-save",
      "read organize",
      "read private-cleanup",
      "read feeds-read cleanup feed-status",
    ]) {
      url.searchParams.set("scope", scopes);
      assert.deepEqual(authorization(url)?.requested, scopes.split(" "));
    }
    for (const scopes of [
      "read feed-status",
      "feeds-read save",
      "feeds-read organize",
      "feeds-read collections",
      "collections",
      "read feed-save",
      "feeds-read cleanup",
      "feeds-read private-cleanup",
      "feed-status",
    ]) {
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
    for (const change of [
      { state: "other" },
      { challenge: "y".repeat(43) },
      { requested: ["read", "cleanup"] },
      { client: "other" },
      { uri: callback + "/changed" },
      { resource: "https://other.example/mcp" },
    ]) {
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
    for (const [key, value] of Object.entries({
      scope: "read delete",
      client_id: "unknown",
      redirect_uri: callback + "/other",
      resource: "https://other.example/mcp",
      code_challenge_method: "plain",
      code_challenge: "short",
      response_type: "token",
    })) {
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
  assert.match(readonly, /list_collections/);
  assert.doesNotMatch(
    await rpc("tools/list", ["feeds-read"]),
    /list_collections/,
  );
  const tagAccess = await rpc("tools/list", ["read", "organize"]);
  const collections = await rpc("tools/list", ["read", "collections"]);
  for (const name of [
    "create_collection",
    "update_collection",
    "delete_collection",
    "move_bookmarks",
    "reorder_collection",
  ]) {
    assert.ok(collections.includes(name));
    assert.ok(!readonly.includes(name) && !tagAccess.includes(name));
  }
  assert.doesNotMatch(collections, /update_bookmark_tags|save_bookmark/);
  assert.match(
    await rpc("tools/call", ["read", "organize"], {
      name: "delete_collection",
      arguments: { id: "invalid" },
    }),
    /not found/i,
  );
  assert.doesNotMatch(
    readonly,
    /save_bookmark|trash_broken_links|restore_bookmark/,
  );
  const save = await rpc("tools/list", ["read", "save"]);
  assert.match(save, /save_bookmark/);
  assert.doesNotMatch(save, /trash_broken_links/);
  const cleanup = await rpc("tools/list", ["read", "cleanup"]);
  assert.match(cleanup, /trash_broken_links/);
  assert.match(readonly, /review_private_links/);
  assert.doesNotMatch(readonly, /trash_private_link/);
  assert.doesNotMatch(cleanup, /trash_private_link/);
  assert.doesNotMatch(await rpc("tools/list", ["feeds-read"]), /private_link/);
  assert.match(
    await rpc("tools/call", ["read", "cleanup"], {
      name: "trash_private_link",
      arguments: { review: "test" },
    }),
    /not found/i,
  );
  const privateTools = await rpc("tools/list", ["read", "private-cleanup"]);
  assert.match(privateTools, /trash_private_link/);
  assert.doesNotMatch(privateTools, /trash_broken_links|restore_bookmark/);
  assert.match(
    await rpc("tools/call", ["read", "private-cleanup"], {
      name: "trash_private_link",
      arguments: { domain: "example.org" },
    }),
    /invalid/i,
  );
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

test("desktop MCP handshake discovers feed tools even after optional resource probes", async () => {
  const version = "2025-06-18";
  function post(method: string, id?: number, params: object = {}) {
    return handleMcp(
      new Request("https://library.example/mcp", {
        method: "POST",
        headers: {
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
          ...(method === "initialize"
            ? {}
            : { "mcp-protocol-version": version }),
        },
        body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
      }),
      "test",
      ["read", "feeds-read"],
    );
  }
  async function request(method: string, id: number, params?: object) {
    const response = await post(method, id, params);
    assert.equal(response.status, 200);
    assert.match(
      response.headers.get("content-type") ?? "",
      /^application\/json\b/,
    );
    return z
      .object({
        jsonrpc: z.literal("2.0"),
        id: z.literal(id),
        result: z.unknown().optional(),
        error: z.unknown().optional(),
      })
      .parse(await response.json());
  }
  const init = await request("initialize", 1, {
    protocolVersion: version,
    capabilities: {},
    clientInfo: { name: "desktop", version: "1" },
  });
  z.object({
    protocolVersion: z.literal(version),
    capabilities: z.object({
      tools: z.object({}),
      resources: z.undefined().optional(),
    }),
  }).parse(init.result);
  const ready = await post("notifications/initialized");
  assert.equal(ready.status, 202);
  assert.equal(await ready.text(), "");
  for (const method of ["resources/list", "resources/templates/list"]) {
    const probe = await request(method, 2);
    z.object({ code: z.literal(-32601) }).parse(probe.error);
  }
  const discovery = await request("tools/list", 3);
  const { tools } = z
    .object({
      tools: z.array(
        z.object({
          name: z.string(),
          inputSchema: z.object({ type: z.literal("object") }),
          annotations: z.object({ readOnlyHint: z.literal(true) }),
        }),
      ),
    })
    .parse(discovery.result);
  assert.ok(tools.some((tool) => tool.name === "list_feeds"));
  assert.ok(tools.some((tool) => tool.name === "library_statistics"));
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

test("private link signals are local, conservative and redact access values", () => {
  const classify = (url: string, error: string | null = null) =>
    classifyPrivateLink(url, "Design notes", error, ["company.example"]);
  for (const host of [
    "localhost",
    "service",
    "wiki.local",
    "foo.internal",
    "[::1]",
    "[fd00::1]",
    "192.168.0.1",
    "172.16.1.1",
    "10.1.1.1",
    "company.example",
    "wiki.company.example.",
  ]) {
    assert.equal(classify("https://" + host)?.confidence, "high", host);
  }
  for (const host of [
    "notcompany.example",
    "company.example.net",
    "linear.app.example",
    "8.8.8.8",
    "github.com",
  ]) {
    assert.equal(classify("https://" + host), undefined, host);
  }
  for (const url of [
    "https://org.atlassian.net",
    "https://linear.app",
    "https://www.notion.so",
    "https://github.com/org/repo",
  ]) {
    assert.equal(classify(url)?.confidence, "low");
  }
  for (const host of [
    "eu-west-1.console.aws.amazon.com",
    "portal.azure.com",
    "console.cloud.google.com",
  ]) {
    assert.equal(classify("https://" + host)?.confidence, "medium");
  }
  assert.equal(
    classify("https://example.org", "http_401")?.confidence,
    "medium",
  );
  assert.equal(classify("https://example.org", "http_403")?.confidence, "low");
  assert.equal(classify("https://example.org", "http_429"), undefined);
  for (const raw of [
    "https://user:SECRET@example.org",
    "https://example.org/?access_token=SECRET",
    "https://example.org/#id_token=SECRET",
    "https://example.org/?X-Amz-Signature=SECRET",
    "https://example.org/invite/SECRET",
    "https://wiki.local/?foo=SECRET",
  ]) {
    const result = classifyPrivateLink(raw, raw, null, []);
    assert.ok(result);
    assert.equal(result.title, null);
    assert.ok(!JSON.stringify(result).includes("SECRET"));
  }
});

test("MCP library and feed discovery keep new writes opt-in", async () => {
  const library = await rpc("tools/list", ["read"]);
  const feeds = await rpc("tools/list", ["feeds-read"]);
  for (const name of ["library_statistics", "review_duplicate_links"]) {
    assert.ok(library.includes(name) && !feeds.includes(name));
  }
  for (const name of ["list_feeds", "search_feed_items"]) {
    assert.ok(feeds.includes(name) && !library.includes(name));
  }
  const previous = [
    "read",
    "feeds-read",
    "save",
    "feed-status",
    "cleanup",
    "private-cleanup",
  ];
  const old = await rpc("tools/list", previous);
  for (const name of ["update_bookmark_tags", "save_feed_item"]) {
    assert.ok(!old.includes(name));
    assert.match(
      await rpc("tools/call", previous, { name, arguments: {} }),
      /not found/i,
    );
  }
  const save = await rpc("tools/list", ["feeds-read", "feed-save"]);
  assert.match(save, /save_feed_item/);
  assert.doesNotMatch(
    save,
    /save_bookmark|search_bookmarks|set_feed_items_read|update_bookmark_tags/,
  );
  const organize = ["read", "organize"];
  assert.match(await rpc("tools/list", organize), /update_bookmark_tags/);
  const ids = ["00000000-0000-4000-8000-000000000001"];
  assert.match(
    await rpc("tools/call", organize, {
      name: "update_bookmark_tags",
      arguments: { action: "trash", ids, tags: "x" },
    }),
    /invalid/i,
  );
  assert.match(
    await rpc("tools/call", organize, {
      name: "update_bookmark_tags",
      arguments: { action: "add", ids, tags: ", " },
    }),
    /Provide/,
  );
  assert.match(
    await rpc("tools/call", ["feeds-read"], {
      name: "search_feed_items",
      arguments: { query: "  " },
    }),
    /invalid/i,
  );
});

test("the assistant guide only publishes registered IDs and origins for this installation", () => {
  const before = env.MCP_CLIENTS;
  const origin = env.ORIGIN;
  try {
    const url = new URL("https://library.example/connecting-ai");
    env.ORIGIN = url.origin;
    delete env.MCP_CLIENTS;
    assert.deepEqual(assistantSetup(url, false), {
      status: "disabled",
      origin: url.origin,
    });
    env.MCP_CLIENTS = "unparseable";
    assert.deepEqual(assistantSetup(url, false), { status: "invalid" });
    env.MCP_CLIENTS = JSON.stringify({
      desk: "http://127.0.0.1:4777/callback",
      work: "https://ai.example/private?key=secret",
    });
    assert.deepEqual(assistantSetup(url, false), {
      status: "configured",
      automatic: false,
      origin: url.origin,
      endpoint: "https://library.example/mcp",
      local: false,
      clients: [
        {
          value: "desk",
          label: "desk",
          origin: "http://127.0.0.1:4777",
        },
        { value: "work", label: "work", origin: "https://ai.example" },
      ],
    });
    assert.deepEqual(
      assistantSetup(new URL("https://other.example/connecting-ai"), false),
      { status: "invalid" },
    );
    assert.equal(assistantTasks[0].value, "feeds-read");
    assert.equal(
      new Set(assistantTasks.map((t) => t.value)).size,
      assistantTasks.length,
    );
  } finally {
    if (before === undefined) delete env.MCP_CLIENTS;
    else env.MCP_CLIENTS = before;
    if (origin === undefined) delete env.ORIGIN;
    else env.ORIGIN = origin;
  }
});

test("user choice binds public client IDs to one exact callback and requires opt-in", () => {
  const before = env.MCP_ENABLED;
  const clients = env.MCP_CLIENTS;
  const origin = env.ORIGIN;
  try {
    delete env.MCP_CLIENTS;
    env.ORIGIN = "https://library.example";
    const uri = "https://assistant.example/return";
    const input = {
      redirect_uris: [uri],
      client_name: "Unverified",
      logo_uri: "https://example.com/logo",
    };
    delete env.MCP_ENABLED;
    assert.equal(registerMcpClient(input), undefined);
    env.MCP_ENABLED = "true";
    const registered = registerMcpClient(input);
    assert.ok(registered);
    assert.equal("client_name" in registered, false);
    assert.equal(
      registerMcpClient({
        ...input,
        token_endpoint_auth_method: "client_secret_basic",
      }),
      undefined,
    );
    for (const redirect_uris of [
      [],
      [uri, uri],
      ["http://example.com/"],
      ["javascript:alert(1)"],
      [uri + "#a"],
      [uri + "?code=x"],
      ["https://good.example@bad.example/"],
    ]) {
      assert.equal(registerMcpClient({ redirect_uris }), undefined);
    }
    const url = new URL(env.ORIGIN + "/oauth/authorize");
    const setup = assistantSetup(url, false);
    assert.ok(setup.status === "configured" && setup.automatic);
    assert.deepEqual(setup.clients, []);
    url.search = new URLSearchParams({
      client_id: registered.client_id,
      redirect_uri: uri,
      resource: setup.endpoint,
      response_type: "code",
      code_challenge_method: "S256",
      code_challenge: "x".repeat(43),
    }).toString();
    assert.ok(authorization(url));
    url.searchParams.set("redirect_uri", uri + "/other");
    assert.equal(authorization(url), undefined);
    url.searchParams.set("redirect_uri", uri);
    env.MCP_ENABLED = "false";
    env.MCP_CLIENTS = JSON.stringify({ fixed: uri });
    assert.equal(authorization(url), undefined);
  } finally {
    if (before === undefined) delete env.MCP_ENABLED;
    else env.MCP_ENABLED = before;
    if (clients === undefined) delete env.MCP_CLIENTS;
    else env.MCP_CLIENTS = clients;
    if (origin === undefined) delete env.ORIGIN;
    else env.ORIGIN = origin;
  }
});

test("OAuth returns to the app through a link outside the consent form", async () => {
  const Page = await loadComponent(
    "../routes/oauth/authorize/+page.svelte",
    "server",
  );
  const data = {
    local: true,
    origin: "http://127.0.0.1:63489",
    uri: "http://127.0.0.1:63489/callback",
    name: "Example",
    client: "dcr:example",
    requested: ["read"],
    proof: "proof",
  };
  function page(form: { callback: string } | null) {
    return JSDOM.fragment(render(Page, { props: { data, form } }).body);
  }
  const consent = page(null);
  assert.equal(consent.querySelector('input[name="collections"]'), null);
  const access = JSDOM.fragment(
    render(Page, {
      props: {
        data: { ...data, requested: ["read", "collections"] },
        form: null,
      },
    }).body,
  );
  const checkbox = access.querySelector('input[name="collections"]');
  assert.ok(checkbox);
  assert.equal(checkbox.hasAttribute("checked"), false);
  const choice = new FormData();
  assert.deepEqual(approvedScopes(["read", "collections"], choice), ["read"]);
  choice.set("collections", "on");
  assert.deepEqual(approvedScopes(["read", "collections"], choice), [
    "read",
    "collections",
  ]);
  assert.ok(consent.querySelector("form"));
  assert.equal(consent.querySelector("a"), null);
  for (const callback of [
    data.uri + "?state=test&code=example",
    "https://assistant.example/callback?state=test&error=access_denied",
  ]) {
    const result = page({ callback });
    assert.equal(result.querySelector("form"), null);
    assert.equal(
      result.querySelector("a[rel=noreferrer]")?.getAttribute("href"),
      callback,
    );
  }
});

test("approval only includes requested writes with a selected read permission", () => {
  const form = new FormData();
  const requested = ["read", "feeds-read", "feed-status", "cleanup"];
  for (const scope of ["feed-status", "cleanup", "feed-save"]) {
    form.set(scope, "on");
  }
  assert.equal(approvedScopes(requested, form), undefined);
  form.set("feeds-read", "on");
  assert.deepEqual(approvedScopes(requested, form), [
    "feeds-read",
    "feed-status",
  ]);
  form.set("read", "on");
  assert.deepEqual(approvedScopes(requested, form), requested);
  assert.deepEqual(approvedScopes(["read"], form), ["read"]);
});

test("permission guide is available with read-only grants and discourages workarounds", async () => {
  const grant = ["feeds-read"];
  const init = await rpc("initialize", grant, {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "test", version: "1" },
  });
  assert.match(init, /connection_access/);
  assert.match(init, /Never bypass permissions through computer use/);
  const guide = await rpc("tools/call", grant, {
    name: "connection_access",
    arguments: {},
  });
  assert.match(guide, /https:\/\/library.example\/connecting-ai#assistants/);
  assert.match(guide, /Mark feed items read or unread/);
  assert.match(guide, /feed-status/);
  assert.doesNotMatch(guide, /access_token|redirect_uri/);
});

test("step-up uses known permissions and never includes tool arguments in challenges", async () => {
  const origin = "https://library.example";
  const check = (name: string, args: object, granted = ["read"]) =>
    scopeChallenge(
      JSON.stringify({
        jsonrpc: "2.0",
        method: "tools/call",
        id: 1,
        params: { name, arguments: args },
      }),
      granted,
      origin,
    );
  for (const response of [
    check("set_feed_items_read", { ids: ["PRIVATE"], read: true }, [
      "feeds-read",
    ]),
    check("connection_access", { request: ["feed-status"] }),
  ]) {
    assert.ok(response);
    assert.equal(response.status, 403);
    assert.equal(
      response.headers.get("WWW-Authenticate"),
      'Bearer error="insufficient_scope", scope="feeds-read feed-status", resource_metadata="https://library.example/.well-known/oauth-protected-resource/mcp"',
    );
    assert.doesNotMatch(await response.text(), /PRIVATE/);
  }
  assert.match(
    check("connection_access", {
      request: ["organize", "feed-save"],
    })?.headers.get("WWW-Authenticate") ?? "",
    /scope="read organize feeds-read feed-save"/,
  );
  assert.equal(check("connection_access", {}), undefined);
  assert.equal(check("connection_access", { request: ["unknown"] }), undefined);
  assert.equal(check("connection_access", { request: ["read"] }), undefined);
  assert.equal(
    check("set_feed_items_read", {}, ["feeds-read", "feed-status"]),
    undefined,
  );
  assert.equal(check("unknown", {}), undefined);
  assert.equal(scopeChallenge("invalid", ["read"], origin), undefined);
});

test("every hidden tool has a matching step-up challenge and every visible tool passes", async () => {
  async function catalog(granted: string[]) {
    const parsed = z
      .object({
        result: z.object({ tools: z.array(z.object({ name: z.string() })) }),
      })
      .parse(JSON.parse(await rpc("tools/list", granted)));
    return new Set(parsed.result.tools.map((tool) => tool.name));
  }
  const all = await catalog(scopes);
  for (const granted of [
    ["read"],
    ["feeds-read"],
    ["read", "cleanup", "organize"],
    ["read", "collections"],
    ["read", "private-cleanup", "save"],
    ["feeds-read", "feed-save"],
    ["feeds-read", "feed-status"],
  ]) {
    const visible = await catalog(granted);
    for (const name of all) {
      const challenge = scopeChallenge(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name, arguments: {} },
        }),
        granted,
        "https://library.example",
      );
      assert.equal(
        challenge?.status,
        visible.has(name) ? undefined : 403,
        name,
      );
    }
  }
});
