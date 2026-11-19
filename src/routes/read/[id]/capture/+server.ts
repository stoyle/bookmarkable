import { bookmarkId } from "#lib/bookmark-input.ts";
import { preferredReaderAssets } from "#lib/server/reader-assets.ts";
import { prioritizeCapture } from "#lib/server/capture-queue.ts";
import { captureNext } from "#lib/server/capture.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async (
  { params, request, url, cookies },
) => {
  if (request.headers.get("origin") !== url.origin) {
    return new Response(null, { status: 403 });
  }
  const id = bookmarkId.safeParse(params.id);
  if (!id.success) return new Response(null, { status: 404 });
  if (
    preferredReaderAssets(cookies) !== "private" &&
    await prioritizeCapture(id.data)
  ) {
    void captureNext();
  }
  return new Response(null, { status: 204 });
};
