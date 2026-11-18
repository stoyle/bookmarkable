import { error } from "@sveltejs/kit";
import { versionNumber } from "#lib/article-version.ts";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { bookmarkTitle } from "#lib/bookmark-title.ts";
import {
  findBookmark,
  findOriginalArticle,
  findVersion,
} from "#lib/server/bookmarks.ts";
import { makeOfflineCopy, offlinePolicy } from "#lib/server/offline-copy.ts";
import type { RequestHandler } from "./$types";

let active = 0;

export const POST: RequestHandler = async ({ params, request, url }) => {
  if (request.headers.get("origin") !== url.origin) {
    error(403, "Open Bookmarkable to save an offline copy.");
  }
  const id = bookmarkId.safeParse(params.id);
  const version = versionNumber(url.searchParams.get("version"));
  if (!id.success || !version) error(404, "Article version unavailable.");
  if (active >= 2) error(429, "Offline copies are busy. Try again shortly.");
  active++;
  try {
    const bookmark = await findBookmark(id.data);
    if (!bookmark || bookmark.trashed_at) error(404, "Bookmark unavailable.");
    const [article, original] = await Promise.all([
      findVersion(id.data, version),
      findOriginalArticle(id.data, version),
    ]);
    if (!article || (!article.article_html && !original)) {
      error(404, "Saved article unavailable.");
    }
    const html = await makeOfflineCopy({
      title: bookmarkTitle(article.title, bookmark.url),
      url: bookmark.url,
      original: original ?? null,
      reader: article.article_html,
    }, AbortSignal.any([request.signal, AbortSignal.timeout(12_000)]));
    return new Response(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition":
          `attachment; filename="bookmarkable-v${version}.html"`,
        "Content-Security-Policy": offlinePolicy,
      },
    });
  } finally {
    active--;
  }
};
