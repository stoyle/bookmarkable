import assert from "node:assert/strict";
import {
  listShares,
  previewShare,
  publishShare,
  readSharedBookmark,
  revokeShare,
} from "../src/lib/server/bookmark-shares.ts";
import {
  changeBookmarkLifecycle,
  saveBookmark,
} from "../src/lib/server/bookmarks.ts";
import { deleteMemberAccount } from "../src/lib/server/account-deletion.ts";
import { database } from "../src/lib/server/db.ts";
import {
  listHighlights,
  saveHighlight,
  setHighlightNote,
} from "../src/lib/server/highlights.ts";
import { ownerId, withLibrary } from "../src/lib/server/library-db.ts";

const db = database();
try {
  const { rows: [{ id: member }] } = await db.query<{ id: string }>(
    "INSERT INTO app_users (name) VALUES ('Sharing test') RETURNING id",
  );
  const source = "https://example.org/shared";
  const { id } = await withLibrary(member, () => saveBookmark({ url: source }));
  await withLibrary(member, async () => {
    await saveHighlight(id, "Shared quote");
    await saveHighlight(id, "Quote without its note");
    await saveHighlight(id, "Private quote");
    const highlights = await listHighlights(id);
    const quote = highlights.find((item) => item.quote === "Shared quote")!;
    const noNote = highlights.find((item) =>
      item.quote === "Quote without its note"
    )!;
    await setHighlightNote(id, quote.id, "Previewed note");
    await setHighlightNote(id, noNote.id, "Private note");

    const stale = await previewShare(id, [], []);
    const draft = await previewShare(id, [quote.id, noNote.id], [quote.id]);
    assert.ok(stale && draft);
    assert.equal(await publishShare(id, stale.id), false);
    assert.equal(await readSharedBookmark(draft.id), undefined);
    assert.equal(
      await withLibrary(ownerId, () => previewShare(id, [], [])),
      undefined,
    );
    assert.equal(
      await withLibrary(ownerId, () => publishShare(id, draft.id)),
      false,
    );

    await setHighlightNote(id, quote.id, "Edited after preview");
    assert.equal(await publishShare(id, draft.id), true);
    assert.equal(await publishShare(id, draft.id), false);
    const shared = await readSharedBookmark(draft.id);
    assert.equal(shared?.source_url, source);
    assert.deepEqual(
      shared?.passages.find((item) => item.quote === quote.quote),
      { quote: quote.quote, note: "Previewed note" },
    );
    assert.deepEqual(
      shared?.passages.find((item) => item.quote === noNote.quote),
      { quote: noNote.quote, note: null },
    );
    assert.equal(shared?.passages.length, 2);
    assert.equal((await listShares(id)).length, 1);
    assert.deepEqual(await withLibrary(ownerId, () => listShares(id)), []);
    assert.equal(
      await withLibrary(ownerId, () => revokeShare(id, draft.id)),
      false,
    );
    assert.equal(await revokeShare(id, draft.id), true);
    assert.equal(await readSharedBookmark(draft.id), undefined);

    const trashedShare = await previewShare(id, [], []);
    assert.ok(trashedShare);
    assert.equal(await publishShare(id, trashedShare.id), true);
    assert.equal(await changeBookmarkLifecycle(id, "trash"), true);
    assert.equal(await readSharedBookmark(trashedShare.id), undefined);
    assert.equal(await changeBookmarkLifecycle(id, "restore"), true);
    assert.equal(await readSharedBookmark(trashedShare.id), undefined);

    const suspendedShare = await previewShare(id, [], []);
    assert.ok(suspendedShare);
    assert.equal(await publishShare(id, suspendedShare.id), true);
    await db.query("UPDATE app_users SET disabled_at = now() WHERE id = $1", [
      member,
    ]);
    assert.equal(await readSharedBookmark(suspendedShare.id), undefined);
    const blockedDraft = await previewShare(id, [], []);
    assert.ok(blockedDraft);
    assert.equal(await publishShare(id, blockedDraft.id), false);
    await db.query("UPDATE app_users SET disabled_at = NULL WHERE id = $1", [
      member,
    ]);
    assert.equal(await readSharedBookmark(suspendedShare.id), undefined);

    assert.equal(await publishShare(id, blockedDraft.id), true);
    assert.equal(await deleteMemberAccount(member), true);
    assert.equal(await readSharedBookmark(blockedDraft.id), undefined);
    assert.equal(
      (await db.query("SELECT FROM bookmark_shares WHERE owner_id = $1", [
        member,
      ])).rowCount,
      0,
    );
  });
  console.log("Bookmark share snapshots, ownership, and revocation passed.");
} finally {
  await db.end();
}
