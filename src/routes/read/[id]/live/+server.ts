import { findBookmark } from "#lib/server/bookmarks.ts";
import { liveArticleHandler } from "#lib/server/live-article.ts";
import { preferredReaderAssets } from "#lib/server/reader-assets.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = liveArticleHandler(async (id) => {
  const item = await findBookmark(id);
  if (item && !item.trashed_at && item.latest_version === null) return item.url;
}, preferredReaderAssets);
