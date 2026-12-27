import { bookmarkFavicon } from "#lib/server/bookmarks.ts";
import { listThumbnail } from "#lib/server/list-thumbnail.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = listThumbnail(bookmarkFavicon);
