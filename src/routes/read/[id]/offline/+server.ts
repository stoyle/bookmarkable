import { error } from "@sveltejs/kit";
import { versionNumber } from "#lib/article-version.ts";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { bookmarkTitle } from "#lib/bookmark-title.ts";
import { readerStyle } from "#lib/reader-style.ts";
import {
  preferredReaderAssets,
  preferredTrackerFiltering,
} from "#lib/server/reader-assets.ts";
import { publisherDomainPolicy } from "#lib/server/publisher-domains.ts";
import { privateReaderHtml } from "#lib/server/article.ts";
import {
  findBookmark,
  findOriginalSnapshot,
  findVersion,
} from "#lib/server/bookmarks.ts";
import { makeOfflineCopy, offlinePolicy } from "#lib/server/offline-copy.ts";
import type { RequestHandler } from "./$types";

let active = 0;

export const POST: RequestHandler = async ({
  params,
  request,
  url,
  cookies,
}) => {
  if (request.headers.get("origin") !== url.origin) {
    error(403, "Open Bookmarkable to save an offline copy.");
  }
  const id = bookmarkId.safeParse(params.id);
  const version = versionNumber(url.searchParams.get("version"));
  const layoutParam = url.searchParams.get("layout");
  const layout = layoutParam === null ? "reader" : readerStyle(layoutParam);
  if (!layout) error(400, "Choose a valid offline layout.");
  const privateReader = preferredReaderAssets(cookies) === "private";
  if (privateReader && layout === "original") {
    error(400, "Turn off Private Reader to download the original layout.");
  }
  if (!id.success || !version) error(404, "Article version unavailable.");
  if (active >= 2) error(429, "Offline copies are busy. Try again shortly.");
  active++;
  try {
    const bookmark = await findBookmark(id.data);
    if (!bookmark || bookmark.trashed_at) error(404, "Bookmark unavailable.");
    const article = await findVersion(id.data, version);
    if (!article || (!article.article_html && !article.has_original)) {
      error(404, "Saved article unavailable.");
    }
    const original =
      !privateReader &&
      article.has_original &&
      (layout === "original" || !article.article_html)
        ? (await findOriginalSnapshot(id.data, version))?.html
        : null;
    if (!article.article_html && !original) {
      error(404, "Saved article unavailable.");
    }
    const exportedLayout = original ? "original" : "reader";
    const html = await makeOfflineCopy(
      {
        title: bookmarkTitle(article.title, bookmark.url),
        url: bookmark.url,
        original: original ?? null,
        reader:
          privateReader && article.article_html
            ? privateReaderHtml(article.article_html)
            : article.article_html,
        byline: article.byline,
        capturedAt: article.captured_at,
      },
      AbortSignal.any([request.signal, AbortSignal.timeout(12_000)]),
      undefined,
      publisherDomainPolicy(preferredTrackerFiltering(cookies)),
    );
    return new Response(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": `attachment; filename="bookmarkable-v${version}-${exportedLayout}.html"`,
        "Content-Security-Policy": offlinePolicy,
      },
    });
  } finally {
    active--;
  }
};
