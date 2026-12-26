import {
  fillMissingBookmarkTitle,
  findBookmark,
} from "#lib/server/bookmarks.ts";
import { liveArticleHandler } from "#lib/server/live-article.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = liveArticleHandler(async (id) => {
  const item = await findBookmark(id);
  if (!item || item.trashed_at || item.latest_version !== null) return;
  return {
    url: item.url,
    saveTitle: (title) => fillMissingBookmarkTitle(item, title),
  };
});
