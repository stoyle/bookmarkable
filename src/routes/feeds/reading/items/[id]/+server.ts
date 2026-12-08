import { error, json } from "@sveltejs/kit";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { findFeedReadingText } from "#lib/server/feeds.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ params }) => {
  const id = bookmarkId.safeParse(params.id);
  if (!id.success) error(404, "Feed item not found.");
  const text = await findFeedReadingText(id.data);
  if (text === undefined) error(404, "Feed item not found.");
  return json({ text }, { headers: { "cache-control": "private, no-store" } });
};
