import assert from "node:assert/strict";
import { starBookmark } from "../src/lib/server/bookmark-star.ts";
import {
  bookmarkNeighbors,
  changeBookmarkLifecycle,
  findBookmark,
  listBookmarks,
  saveBookmark,
  setRead,
} from "../src/lib/server/bookmarks.ts";
import { readLibraryFilters } from "../src/lib/library-url.ts";
import { libraryExport } from "../src/lib/server/library-export.ts";
import { withLibrary } from "../src/lib/server/library-db.ts";
import { database } from "../src/lib/server/db.ts";

function starRequest(id: string, value: string) {
  return {
    request: new Request("http://localhost/?/star", {
      method: "POST",
      body: new URLSearchParams({ id, starred: value }),
    }),
  };
}

const db = database();
const {
  rows: [owner, other],
} = await db.query<{ id: string }>(
  "INSERT INTO app_users (name) VALUES ('Stars owner'), ('Other library') RETURNING id",
);
try {
  await withLibrary(owner.id, async () => {
    const first = await saveBookmark({ url: "https://example.invalid/first" });
    const second = await saveBookmark({
      url: "https://example.invalid/second",
    });
    await db.query(
      "UPDATE bookmarks SET saved_at = saved_at - interval '1 hour' WHERE id = $1",
      [first.id],
    );
    const starred = readLibraryFilters(new URL("http://localhost/starred"));
    assert.equal((await findBookmark(first.id))?.starred, false);
    assert.equal((await listBookmarks(starred)).bookmarks.length, 0);

    assert.deepEqual(await starBookmark(starRequest(first.id, "true")), {
      message: "Starred.",
    });
    await starBookmark(starRequest(second.id, "true"));
    await setRead(second.id, true);
    assert.deepEqual(
      (await listBookmarks(starred)).bookmarks.map(({ id }) => id),
      [second.id, first.id],
    );
    assert.equal((await findBookmark(first.id))?.read_at, null);
    assert.deepEqual(
      (await listBookmarks({ ...starred, status: "read" })).bookmarks.map(
        ({ id }) => id,
      ),
      [second.id],
    );

    const invalid = await starBookmark(starRequest(second.id, "toggle"));
    assert.ok("status" in invalid);
    assert.equal(invalid.status, 400);
    const forbidden = await withLibrary(other.id, () =>
      starBookmark(starRequest(first.id, "false")),
    );
    assert.ok("status" in forbidden);
    assert.equal(forbidden.status, 404);

    await starBookmark(starRequest(second.id, "false"));
    assert.deepEqual(await bookmarkNeighbors(starred, second.id), {
      previous: null,
      next: first.id,
    });
    await changeBookmarkLifecycle(first.id, "trash");
    assert.equal((await listBookmarks(starred)).bookmarks.length, 0);
    await changeBookmarkLifecycle(first.id, "restore");
    assert.deepEqual(
      (await listBookmarks(starred)).bookmarks.map(({ id }) => id),
      [first.id],
    );

    let exported = "";
    for await (const chunk of libraryExport()) exported += chunk;
    assert.deepEqual(
      JSON.parse(exported).bookmarks.map(
        ({ id, starred }: { id: string; starred: boolean }) => [id, starred],
      ),
      [
        [first.id, true],
        [second.id, false],
      ],
    );
  });
  console.log("Starred bookmark database checks passed.");
} finally {
  await db.query("DELETE FROM app_users WHERE id = ANY($1::uuid[])", [
    [owner.id, other.id],
  ]);
  await db.end();
}
