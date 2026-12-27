import {
  bookmarkCapMessage,
  isBookmarkCapError,
} from "#lib/server/bookmark-cap.ts";
import { captureEditInput, captureInput } from "#lib/bookmark-input.ts";
import { listCollections } from "#lib/server/collections.ts";
import { collectionChoices } from "#lib/collections.ts";
import { bookmarkTitle } from "#lib/bookmark-title.ts";
import {
  bookmarkDevice,
  findBookmark,
  listTags,
  saveBookmark,
  updateCapture,
} from "#lib/server/bookmarks.ts";
import { saveHighlight } from "#lib/server/highlights.ts";
import type { RequestHandler } from "./$types";

const capture: RequestHandler = async ({ request, url }) => {
  if (request.headers.get("origin") !== url.origin) {
    return Response.json(
      { error: "Open Bookmarkable to save this page." },
      {
        status: 403,
      },
    );
  }

  const body = await request.text();
  if (body.length > 24_000) {
    return Response.json({ error: "This link is too long." }, { status: 413 });
  }

  let input: unknown;
  try {
    input = JSON.parse(body);
  } catch {
    return Response.json({ error: "Invalid bookmark data." }, { status: 400 });
  }

  if (request.method === "PATCH") {
    const edit = captureEditInput.safeParse(input);
    if (!edit.success) {
      return Response.json(
        { error: edit.error.issues[0].message },
        { status: 400 },
      );
    }
    if (!(await updateCapture(edit.data))) {
      return Response.json(
        { error: "This bookmark is no longer in your library." },
        { status: 404 },
      );
    }
    return Response.json({ message: "Changes saved." });
  }

  const result = captureInput.safeParse(input);
  if (!result.success) {
    return Response.json(
      { error: result.error.issues[0].message },
      {
        status: 400,
      },
    );
  }

  try {
    const bookmark = await saveBookmark({
      ...result.data,
      origin: { kind: result.data.via ?? "bookmarklet" },
      device:
        result.data.via === "iphone"
          ? "mobile"
          : bookmarkDevice(request.headers),
    });
    const passageSaved =
      result.data.quote &&
      (await saveHighlight(bookmark.id, result.data.quote));
    const saved =
      result.data.via !== "iphone" && !bookmark.trashed
        ? await findBookmark(bookmark.id)
        : undefined;
    const editor =
      saved && !saved.trashed_at
        ? {
            title: bookmarkTitle(saved.title, saved.url),
            tags: saved.tags.join(", "),
            readLater: saved.read_at === null,
            suggestedTags: await listTags(),
            collection: saved.collection_id ?? "",
            choices: collectionChoices(await listCollections()),
          }
        : undefined;
    return Response.json(
      {
        ...bookmark,
        editor,
        message: passageSaved ? "Passage saved." : bookmark.message,
      },
      { status: bookmark.created ? 201 : 200 },
    );
  } catch (error) {
    if (!isBookmarkCapError(error)) throw error;
    return Response.json({ error: bookmarkCapMessage }, { status: 409 });
  }
};

export { capture as POST, capture as PATCH };
