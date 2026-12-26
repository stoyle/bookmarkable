import { versionNumber } from "#lib/article-version.ts";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { feedReaderImage } from "#lib/server/feed-reader-images.ts";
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

export const GET: RequestHandler = async ({
  params,
  url,
  request,
  cookies,
  locals,
}) => {
  const missing = () => new Response(null, { status: 404 });
  const site = request.headers.get("sec-fetch-site");
  if (
    preferredReaderAssets(cookies) !== "proxied" ||
    (site && site !== "same-origin" && site !== "none")
  )
    return missing();
  const id = bookmarkId.safeParse(params.id);
  const version = versionNumber(url.searchParams.get("version"));
  if (!id.success || !/^\d{1,3}$/.test(params.index)) {
    return missing();
  }
  const index = Number(params.index);
  if (index >= readerImageLimit) return missing();
  const token = url.searchParams.get("token");
  let sourceUrl: string | null | undefined;
  if (version) {
    const image = await findReaderImage(id.data, version, index);
    sourceUrl =
      image?.source ??
      (image?.legacy_html && savedReaderImage(image.legacy_html, index));
  } else if (token && locals.account && !url.searchParams.has("version")) {
    sourceUrl = feedReaderImage(
      locals.account.id,
      `bookmark:${id.data}`,
      token,
      index,
    );
  }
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
