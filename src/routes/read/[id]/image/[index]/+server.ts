import { versionNumber } from "#lib/article-version.ts";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { findReaderImage } from "#lib/server/bookmarks.ts";
import {
  preferredReaderAssets,
  preferredTrackerFiltering,
} from "#lib/server/reader-assets.ts";
import { publisherDomainPolicy } from "#lib/server/publisher-domains.ts";
import { publisherRasterResponse } from "#lib/server/publisher-cache.ts";
import {
  readCachedRaster,
  readerImageLimit,
  savedReaderImage,
} from "#lib/server/reader-images.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async (
  { params, url, request, cookies },
) => {
  const missing = () => new Response(null, { status: 404 });
  const site = request.headers.get("sec-fetch-site");
  if (
    preferredReaderAssets(cookies) !== "proxied" ||
    (site && site !== "same-origin" && site !== "none")
  ) return missing();
  const id = bookmarkId.safeParse(params.id);
  const version = versionNumber(url.searchParams.get("version"));
  if (!id.success || !version || !/^\d{1,3}$/.test(params.index)) {
    return missing();
  }
  const index = Number(params.index);
  if (index >= readerImageLimit) return missing();
  const image = await findReaderImage(id.data, version, index);
  const sourceUrl = image?.source ??
    (image?.legacy_html && savedReaderImage(image.legacy_html, index));
  if (!sourceUrl) return missing();
  try {
    return publisherRasterResponse(
      request,
      await readCachedRaster(
        sourceUrl,
        publisherDomainPolicy(preferredTrackerFiltering(cookies)),
      ),
    );
  } catch {
    return missing();
  }
};
