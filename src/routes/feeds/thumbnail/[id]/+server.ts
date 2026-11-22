import { findFeedThumbnailUrl } from "#lib/server/feeds.ts";
import { listThumbnail } from "#lib/server/list-thumbnail.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = listThumbnail(findFeedThumbnailUrl);
