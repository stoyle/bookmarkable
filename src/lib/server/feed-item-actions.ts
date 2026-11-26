import { fail, type RequestEvent } from "@sveltejs/kit";
import { bookmarkId } from "#lib/bookmark-input.ts";
import {
  bookmarkCapMessage,
  isBookmarkCapError,
} from "#lib/server/bookmark-cap.ts";
import { bookmarkDevice, saveBookmark } from "#lib/server/bookmarks.ts";
import { findFeedItem, markFeedItem } from "./feeds.ts";

export const feedItemActions = {
  mark: async ({ request }: RequestEvent) => {
    const fields = await request.formData();
    const id = bookmarkId.safeParse(fields.get("item"));
    const state = fields.get("state");
    if (!id.success || (state !== "read" && state !== "unread")) {
      return fail(400, { error: "Choose a feed item and reading state." });
    }
    if (!await markFeedItem(id.data, state === "read")) {
      return fail(404, { error: "Feed item not found." });
    }
    return { message: state === "read" ? "Marked read." : "Marked unread." };
  },
  save: async ({ request }: RequestEvent) => {
    const fields = await request.formData();
    const id = bookmarkId.safeParse(fields.get("item"));
    const destination = fields.get("destination");
    if (!id.success || (destination !== "queue" && destination !== "library")) {
      return fail(400, { error: "Choose where to save the feed item." });
    }
    const item = await findFeedItem(id.data);
    if (!item) return fail(404, { error: "Feed item not found." });
    try {
      const bookmark = await saveBookmark({
        url: item.url,
        title: item.title,
        readLater: destination === "queue",
        device: bookmarkDevice(request.headers),
        origin: {
          kind: "feed",
          title: item.feed_title || new URL(item.feed_url).hostname,
        },
      });
      return { message: bookmark.message };
    } catch (error) {
      if (isBookmarkCapError(error)) {
        return fail(409, { error: bookmarkCapMessage });
      }
      throw error;
    }
  },
};
