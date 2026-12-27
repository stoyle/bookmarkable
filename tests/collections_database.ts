import assert from "node:assert/strict";
import { database } from "../src/lib/server/db.ts";
import { withLibrary } from "../src/lib/server/library-db.ts";
import {
  listCollections,
  moveBookmarks,
  saveCollection,
  removeCollection,
} from "../src/lib/server/collections.ts";
import {
  findBookmark,
  setPinned,
  bookmarkNeighbors,
  listBookmarks,
  saveBookmark,
  updateCapture,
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
    assert.equal((await listBookmarks(board)).bookmarks[0].id, first.id);
    assert.equal((await bookmarkNeighbors(board, first.id)).next, second.id);
    assert.equal((await findBookmark(first.id))?.starred, false);
    assert.equal((await list(""))[0].id, second.id);
    assert.equal(await moveBookmarks([first.id, second.id], child.id), 2);
    assert.equal((await list(child.id)).length, 2);
    assert.equal(await updateCapture({ id: second.id, collection: "" }), true);
    assert.equal((await findBookmark(second.id))?.collection_id, null);
    await withLibrary(other.id, async () => {
      assert.deepEqual(await listCollections(), []);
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
  });
} finally {
  await db.query("DELETE FROM app_users WHERE id=ANY($1::uuid[])", [
    [owner.id, other.id],
  ]);
  await db.end();
}
