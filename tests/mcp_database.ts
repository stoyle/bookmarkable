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
  const code = await issueCode(session.id, grant, "read");
  const params = new URLSearchParams({
    ...client,
    code,
    grant_type: "authorization_code",
    code_verifier: secretToken(),
  });
  assert.equal(await exchangeCode(params, resource), undefined);
  params.set("code_verifier", verifier);
  const token = await exchangeCode(params, resource);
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
