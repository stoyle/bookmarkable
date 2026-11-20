import { bookmarkId } from "#lib/bookmark-input.ts";
import {
  preferredReaderAssets,
  preferredTrackerFiltering,
} from "#lib/server/reader-assets.ts";
import { publisherDomainPolicy } from "#lib/server/publisher-domains.ts";
import { findThumbnailUrl } from "#lib/server/bookmarks.ts";
import { readCachedRaster } from "#lib/server/reader-images.ts";
import { publisherRasterResponse } from "#lib/server/publisher-cache.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ params, request, cookies }) => {
  const site = request.headers.get("sec-fetch-site");
  if (
    preferredReaderAssets(cookies) === "private" ||
    (site && site !== "same-origin" && site !== "none")
  ) {
    return new Response(null, { status: 404 });
  }
  const id = bookmarkId.safeParse(params.id);
  if (!id.success) return new Response(null, { status: 404 });
  const url = await findThumbnailUrl(id.data);
  if (url) {
    try {
      return publisherRasterResponse(
        request,
        await readCachedRaster(
          url,
          publisherDomainPolicy(preferredTrackerFiltering(cookies)),
        ),
      );
    } catch {
      // A failed source uses the library's thumbnail placeholder.
    }
  }
  return new Response(null, { status: 404 });
};
