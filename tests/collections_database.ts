import assert from "node:assert/strict";
import { nestedCollectionCounts } from "../src/lib/collections.ts";
import { database } from "../src/lib/server/db.ts";
import { withLibrary } from "../src/lib/server/library-db.ts";
import {
  listCollections,
  collectionCounts,
  listCollectionOrder,
  reorderCollections,
  moveBookmarks,
  saveCollection,
  removeCollection,
} from "../src/lib/server/collections.ts";
import {
  findBookmark,
  setPinned,
  setStarred,
  changeBookmarkLifecycle,
  bookmarkNeighbors,
  listBookmarks,
  listPinOrder,
  reorderPins,
  saveBookmark,
  updateCapture,
  updateDetails,
} from "../src/lib/server/bookmarks.ts";
import { parseImportFile } from "../src/lib/server/import-file.ts";
import { importBookmarks } from "../src/lib/server/library-import.ts";
import { readLibraryFilters } from "../src/lib/library-url.ts";

const db = database();
const {
  rows: [owner, other],
} = await db.query<{ id: string }>(
  "INSERT INTO app_users (name) VALUES ('Collections'), ('Other') RETURNING id",
);
const input = { id: "", parent: "", name: "Research", icon: "📚" };
try {
  await withLibrary(owner.id, async () => {
    const root = await saveCollection(input);
    assert.ok(root.id);
    const child = await saveCollection({
      ...input,
      parent: root.id,
      name: "Books",
    });
    assert.ok(child.id);
    assert.ok(
      (await saveCollection({ ...input, id: root.id, parent: child.id })).error,
    );
    assert.ok((await saveCollection({ ...input, name: "research" })).error);
    assert.equal(await removeCollection(root.id), false);
    const spare = await saveCollection({ ...input, name: "Another" });
    assert.ok(spare.id);
    const nested = await saveCollection({
      ...input,
      name: "Articles",
      parent: root.id,
    });
    assert.ok(nested.id);
    const top = await listCollectionOrder("");
    const inside = await listCollectionOrder(root.id);
    const reorder = {
      parent: "",
      ids: [root.id, spare.id],
      revision: top.revision,
    };
    assert.equal(
      await reorderCollections({ ...reorder, ids: [root.id, root.id] }),
      false,
    );
    assert.equal(
      await reorderCollections({ ...reorder, ids: [root.id, nested.id] }),
      false,
    );
    assert.equal(
      await withLibrary(other.id, () => reorderCollections(reorder)),
      false,
    );
    assert.ok(await reorderCollections(reorder));
    assert.equal(
      await reorderCollections({ ...reorder, ids: [spare.id, root.id] }),
      false,
    );
    assert.ok(
      await reorderCollections({
        parent: root.id,
        ids: [child.id, nested.id],
        revision: inside.revision,
      }),
    );
    assert.deepEqual(
      (await listCollections()).map((c) => c.id),
      [root.id, child.id, nested.id, spare.id],
    );
    await saveCollection({ id: spare.id, name: "Aardvark" });
    assert.deepEqual(
      (await listCollectionOrder("")).items.map((c) => c.id),
      [root.id, spare.id],
    );
    await saveCollection({ id: spare.id, parent: root.id });
    assert.deepEqual(
      (await listCollectionOrder(root.id)).items.map((c) => c.id),
      [child.id, nested.id, spare.id],
    );
    assert.ok(await removeCollection(spare.id));
    assert.ok(await removeCollection(nested.id));
    const first = await saveBookmark({
      url: "https://example.org/one",
      collection: root.id,
    });
    const second = await saveBookmark({ url: "https://example.org/two" });
    const list = async (collection: string) =>
      (
        await listBookmarks(
          readLibraryFilters(
            new URL("http://localhost/library?collection=" + collection),
          ),
        )
      ).bookmarks;
    assert.equal((await list("unfiled"))[0].id, second.id);
    const board = readLibraryFilters(
      new URL("http://localhost/library?layout=bookmarks"),
    );
    assert.equal(await setPinned(first.id, true), true);
    assert.deepEqual(await collectionCounts(), {
      "": 2,
      [root.id]: 1,
      unfiled: 1,
    });
    const unfiled = { ...board, collection: "unfiled" };
    for (const filters of [board, unfiled, { ...board, collection: root.id }]) {
      const result = await listBookmarks(filters);
      assert.deepEqual(
        result.pins?.items.map((item) => item.id),
        [first.id],
      );
      assert.deepEqual(
        result.recent.map((item) => item.id),
        filters.collection === root.id ? [] : [second.id],
      );
      assert.equal(result.matchingCount, result.bookmarks.length);
    }
    assert.equal((await bookmarkNeighbors(unfiled, first.id)).next, second.id);
    assert.equal(
      (await bookmarkNeighbors(unfiled, second.id)).previous,
      first.id,
    );
    assert.equal(
      (
        await listBookmarks({
          ...board,
          collection: child.id,
          host: "example.org",
        })
      ).pins,
      null,
    );
    assert.equal(
      (await listBookmarks({ ...unfiled, query: "example" })).bookmarks.some(
        (b) => b.id === first.id,
      ),
      false,
    );
    await setStarred(first.id, true);
    await setStarred(first.id, false);
    assert.equal((await findBookmark(first.id))?.pinned, true);
    await changeBookmarkLifecycle(first.id, "trash");
    assert.deepEqual(await collectionCounts(), { "": 1, unfiled: 1 });
    assert.deepEqual((await listBookmarks(board)).pins?.items, []);
    await changeBookmarkLifecycle(first.id, "restore");
    assert.equal((await bookmarkNeighbors(board, first.id)).next, second.id);
    assert.equal((await findBookmark(first.id))?.starred, false);
    assert.equal((await list(""))[0].id, second.id);
    assert.equal(await moveBookmarks([first.id, second.id], child.id), 2);
    assert.equal((await list(child.id)).length, 2);
    assert.deepEqual(await collectionCounts(), { "": 2, [child.id]: 2 });
    assert.equal(await updateCapture({ id: second.id, collection: "" }), true);
    assert.equal((await findBookmark(second.id))?.collection_id, null);
    await withLibrary(other.id, async () => {
      assert.deepEqual(await listCollections(), []);
      assert.deepEqual(await collectionCounts(), { "": 0 });
      assert.deepEqual((await listBookmarks(board)).pins?.items, []);
      assert.equal(await setPinned(first.id, false), false);
      assert.equal(await removeCollection(child.id), false);
      const foreign = await saveBookmark({
        url: "https://example.org/foreign",
      });
      assert.equal(await moveBookmarks([foreign.id], child.id), 0);
      assert.equal(
        await updateCapture({ id: foreign.id, collection: child.id }),
        false,
      );
      assert.ok(
        (await saveCollection({ ...input, parent: root.id ?? "" })).error,
      );
    });
    assert.equal(await removeCollection(child.id), true);
    assert.equal((await list("unfiled")).length, 2);
    const { bookmarks } = parseImportFile(
      `<!DOCTYPE NETSCAPE-Bookmark-file-1>
   <DL><DT><H3>Research</H3><DL><DT><H3>Articles</H3><DL><DT><A HREF="https://example.org/three">Three</A>
   <DT><A HREF="https://example.org/one">One</A></DL></DL></DL>`,
      false,
    );
    assert.equal(await importBookmarks(bookmarks), 1);
    assert.equal(await importBookmarks(bookmarks), 0);
    const folders = await listCollections();
    assert.equal(folders.length, 2);
    assert.deepEqual(folders[1].path, ["Research", "Articles"]);
    assert.equal((await list(folders[1].id))[0].title, "Three");
    assert.equal((await findBookmark(first.id))?.collection_id, null);
    for (let i = 0; i < 6; i++) {
      const { id } = await saveBookmark({
        url: `https://example.org/pin-${i}`,
      });
      await setPinned(id, true);
    }
    const later = await listBookmarks({ ...board, page: 2, pinPage: 2 });
    assert.equal(later.pins?.items[0].id, first.id);
    assert.equal(later.bookmarks.length, 0);
    assert.equal(later.matchingCount, 0);
    assert.equal(later.recent.length, 2);
    assert.equal((await listBookmarks(board)).pins?.hasNext, true);
    const before = await listPinOrder();
    const ids = before.items.map((item) => item.id).reverse();
    assert.equal(
      await reorderPins([ids[0], ...ids.slice(0, -1)], before.revision),
      false,
    );
    assert.equal(
      await reorderPins([second.id, ...ids.slice(1)], before.revision),
      false,
    );
    await withLibrary(other.id, async () => {
      assert.equal(await reorderPins(ids, before.revision), false);
    });
    assert.equal(await reorderPins(ids, before.revision), true);
    assert.equal(await reorderPins([...ids].reverse(), before.revision), false);
    assert.deepEqual(
      (await listBookmarks(unfiled)).pins?.items.map((row) => row.id),
      ids.slice(0, 6),
    );
    assert.equal(
      (await listBookmarks({ ...board, pinPage: 2 })).pins?.items[0].id,
      ids[6],
    );
    assert.equal((await bookmarkNeighbors(board, ids[5])).next, ids[6]);
    assert.equal((await bookmarkNeighbors(board, ids[1])).previous, ids[0]);
    await setPinned(first.id, false);
    const after = await listBookmarks({ ...board, pinPage: 2 });
    assert.equal(after.pins?.page, 1);
    assert.equal(after.matchingCount, 0);
    assert.equal(after.recent.length, 3);
    assert.equal(
      after.recent.some((b) => b.id === first.id),
      true,
    );
    const latest: string[] = [];
    for (let i = 0; i < 8; i++) {
      const item = await saveBookmark({
        url: `https://example.org/recent-${i}`,
      });
      latest.unshift(item.id);
    }
    const home = await listBookmarks(board);
    assert.deepEqual(
      home.recent.map((row) => row.id),
      latest.slice(0, 6),
    );
    assert.equal(home.matchingCount, 5);
    assert.equal(home.bookmarks[0].id, latest[6]);
    const hidden = await listBookmarks({ ...board, older: false });
    assert.deepEqual(hidden.bookmarks, []);
    assert.equal(hidden.matchingCount, 5);
    assert.equal(hidden.hasNext, false);
    const folder = await listBookmarks(unfiled);
    assert.equal(folder.bookmarks.length, 4);
    assert.equal(folder.recent.length, 6);
    assert.equal(
      (await bookmarkNeighbors(unfiled, folder.bookmarks[3].id)).next,
      latest[0],
    );
    assert.equal((await bookmarkNeighbors(board, latest[5])).next, latest[6]);
    const old = await listBookmarks({ ...board, collection: folders[1].id });
    assert.deepEqual(old.recent, []);
    assert.equal(old.bookmarks[0].title, "Three");
    assert.equal(
      (await listBookmarks({ ...unfiled, host: "example.org" })).bookmarks
        .length,
      16,
    );

    const [parent, articles] = folders;
    const deep = await saveCollection({
      ...input,
      name: "Technology",
      parent: articles.id,
    });
    assert.ok(deep.id);
    const fresh = await saveBookmark({
      url: "https://example.org/tree",
      collection: deep.id,
    });
    const scope = { ...board, collection: parent.id, tree: true };
    const direct = await listBookmarks({ ...scope, tree: false });
    assert.equal(direct.matchingCount, 0);
    assert.deepEqual(direct.recent, []);
    const branch = await listBookmarks(scope);
    assert.equal(branch.matchingCount, 1);
    assert.equal(branch.bookmarks[0].title, "Three");
    assert.deepEqual(
      branch.recent.map((item) => item.id),
      [fresh.id],
    );
    assert.equal(
      (await bookmarkNeighbors(scope, branch.bookmarks[0].id)).next,
      fresh.id,
    );
    assert.equal(
      (await listBookmarks({ ...scope, host: "example.org" })).matchingCount,
      2,
    );
    assert.equal(
      (await listBookmarks({ ...scope, layout: undefined })).matchingCount,
      2,
    );
    assert.deepEqual(
      nestedCollectionCounts(await listCollections(), await collectionCounts()),
      { [parent.id]: 2, [articles.id]: 1 },
    );
    await withLibrary(other.id, async () => {
      assert.equal((await listBookmarks(scope)).matchingCount, 0);
      const elsewhere = await saveBookmark({
        url: "https://example.com/foreign-details",
      });
      assert.equal(
        await updateDetails(elsewhere.id, {
          collection: deep.id,
          tags: ["foreign"],
          notes: "foreign",
        }),
        false,
      );
      assert.deepEqual((await findBookmark(elsewhere.id))?.tags, []);
    });
    assert.ok(
      await updateDetails(fresh.id, {
        collection: parent.id,
        tags: ["reader"],
        notes: "Filed",
      }),
    );
    const filed = await findBookmark(fresh.id);
    assert.equal(filed?.collection_id, parent.id);
    assert.deepEqual(filed?.tags, ["reader"]);
    assert.equal(filed?.notes, "Filed");
    assert.ok(await updateDetails(fresh.id, { tags: [], notes: "Changed" }));
    assert.equal((await findBookmark(fresh.id))?.collection_id, parent.id);
    assert.ok(
      await updateDetails(fresh.id, {
        collection: "",
        tags: [],
        notes: "Unfiled",
      }),
    );
    assert.equal((await findBookmark(fresh.id))?.collection_id, null);
  });
} finally {
  await db.query("DELETE FROM app_users WHERE id=ANY($1::uuid[])", [
    [owner.id, other.id],
  ]);
  await db.end();
}
