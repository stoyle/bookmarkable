import {
  bookmarkCapMessage,
  isBookmarkCapError,
} from "#lib/server/bookmark-cap.ts";
import { captureInput } from "#lib/bookmark-input.ts";
import { bookmarkDevice, saveBookmark } from "#lib/server/bookmarks.ts";
import { saveHighlight } from "#lib/server/highlights.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async ({ request, url }) => {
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
    return Response.json(
      {
        ...bookmark,
        message: passageSaved ? "Passage saved." : bookmark.message,
      },
      { status: bookmark.created ? 201 : 200 },
    );
  } catch (error) {
    if (!isBookmarkCapError(error)) throw error;
    return Response.json({ error: bookmarkCapMessage }, { status: 409 });
  }
};
