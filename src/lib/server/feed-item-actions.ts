import { fail, type RequestEvent } from "@sveltejs/kit";
import { bookmarkId } from "#lib/bookmark-input.ts";
import {
  bookmarkCapMessage,
  isBookmarkCapError,
} from "#lib/server/bookmark-cap.ts";
import { bookmarkDevice } from "#lib/server/bookmarks.ts";
import { markFeedItem, saveFeedEntry } from "./feeds.ts";

export const feedItemActions = {
  mark: async ({ request }: RequestEvent) => {
    const fields = await request.formData();
    const id = bookmarkId.safeParse(fields.get("item"));
    const state = fields.get("state");
    if (!id.success || (state !== "read" && state !== "unread")) {
      return fail(400, { error: "Choose a feed item and reading state." });
    }
    if (!(await markFeedItem(id.data, state === "read"))) {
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
    try {
      const bookmark = await saveFeedEntry(
        id.data,
        destination === "queue",
        bookmarkDevice(request.headers),
      );
      if (!bookmark) return fail(404, { error: "Feed item not found." });
      return { message: bookmark.message };
    } catch (error) {
      if (isBookmarkCapError(error)) {
        return fail(409, { error: bookmarkCapMessage });
      }
      throw error;
    }
  },
};
