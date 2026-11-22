import { allowsLiveArticle } from "#lib/publisher-capture-notice.ts";
import { findBookmark } from "#lib/server/bookmarks.ts";
import { latestCaptureFailureCode } from "#lib/server/library-health.ts";
import { liveArticleHandler } from "#lib/server/live-article.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = liveArticleHandler(async (id) => {
  const item = await findBookmark(id);
  if (
    !item || item.trashed_at || item.latest_version ||
    item.capture_state !== "unavailable"
  ) return;
  if (allowsLiveArticle(await latestCaptureFailureCode(id))) return item.url;
});
