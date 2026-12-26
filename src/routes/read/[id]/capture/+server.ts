import { bookmarkId } from "#lib/bookmark-input.ts";
import { preferredReaderAssets } from "#lib/server/reader-assets.ts";
import { findBookmark } from "#lib/server/bookmarks.ts";
import { youtubeVideoId } from "#lib/youtube.ts";
import {
  prioritizeCapture,
  queueOpenedArticle,
} from "#lib/server/capture-queue.ts";
import { captureNext } from "#lib/server/capture.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async ({
  params,
  request,
  url,
  cookies,
  locals,
}) => {
  if (!locals.account || request.headers.get("origin") !== url.origin) {
    return new Response(null, { status: 403 });
  }
  const id = bookmarkId.safeParse(params.id);
  if (!id.success) return new Response(null, { status: 404 });
  const bookmark = await findBookmark(id.data);
  if (!bookmark || bookmark.trashed_at || youtubeVideoId(bookmark.url)) {
    return new Response(null, { status: 404 });
  }
  const queued = bookmark.auto_copy_on_open
    ? await queueOpenedArticle(id.data)
    : bookmark.capture_state === "pending" &&
      preferredReaderAssets(cookies) !== "private" &&
      (await prioritizeCapture(id.data));
  if (queued) void captureNext();
  return new Response(null, { status: 204 });
};
