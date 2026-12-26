import { findFeedItem } from "#lib/server/feeds.ts";
import { liveArticleHandler } from "#lib/server/live-article.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = liveArticleHandler(findFeedItem);
