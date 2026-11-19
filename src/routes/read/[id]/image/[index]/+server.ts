import { versionNumber } from "#lib/article-version.ts";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { findVersion } from "#lib/server/bookmarks.ts";
import { preferredReaderAssets } from "#lib/server/reader-assets.ts";
import {
  readCachedRaster,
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
  const article = await findVersion(id.data, version);
  const sourceUrl = article?.article_html &&
    savedReaderImage(article.article_html, Number(params.index));
  if (!sourceUrl) return missing();
  try {
    const { source, type } = await readCachedRaster(sourceUrl);
    return new Response(new Uint8Array(source), {
      headers: {
        "Content-Type": type,
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    });
  } catch {
    return missing();
  }
};
