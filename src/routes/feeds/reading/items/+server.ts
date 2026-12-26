import { error, json } from "@sveltejs/kit";
import { z } from "zod";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { feedReadingView } from "#lib/server/feed-reading-view.ts";
import {
  feedReadingBatch,
  feedReadingBatchSize,
  markFeedItems,
} from "#lib/server/feeds.ts";
import { preferredReaderAssets } from "#lib/server/reader-assets.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ url, cookies }) => {
  const { scope, resumed } = feedReadingView(url);
  const offset = Number(url.searchParams.get("offset"));
  if (
    !resumed ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 2_147_483_647 - feedReadingBatchSize ||
    offset % feedReadingBatchSize !== 0
  )
    error(400, "Choose a page in the reading queue.");
  return json(
    await feedReadingBatch(
      scope,
      offset,
      preferredReaderAssets(cookies) !== "private",
    ),
  );
};

const readingIds = z.array(bookmarkId).min(1).max(30);

export const POST: RequestHandler = async ({ request }) => {
  const fields = await request.formData();
  const ids = readingIds.safeParse(fields.getAll("item"));
  const state = fields.get("state");
  if (!ids.success || (state !== "read" && state !== "unread")) {
    error(400, "Choose feed items and a reading state.");
  }
  const marked = await markFeedItems(ids.data, state === "read");
  return json(marked.map(({ id }) => id));
};
