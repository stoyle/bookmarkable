import { fail, redirect } from "@sveltejs/kit";
import { bookmarkId, saveInput } from "#lib/bookmark-input.ts";
import {
  bookmarkCapMessage,
  isBookmarkCapError,
} from "#lib/server/bookmark-cap.ts";
import { saveBookmark } from "#lib/server/bookmarks.ts";
import { captureNext } from "#lib/server/capture.ts";
import {
  feedInbox,
  findFeedItem,
  markFeedItem,
  subscribeToFeed,
  unsubscribeFromFeed,
} from "#lib/server/feeds.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ url, depends }) => {
  depends("app:feeds");
  const feed = bookmarkId.safeParse(url.searchParams.get("feed")).data ?? null;
  const unread = url.searchParams.get("view") === "unread";
  const requested = Number(url.searchParams.get("page"));
  const page = Number.isSafeInteger(requested)
    ? Math.min(Math.max(requested, 1), 1000)
    : 1;
  return { ...await feedInbox(feed, unread, page), feed, unread, page };
};

export const actions: Actions = {
  subscribe: async ({ request }) => {
    const fields = await request.formData();
    const input = saveInput.safeParse({ url: fields.get("url") });
    if (!input.success) {
      return fail(400, { error: "Enter a complete RSS or Atom feed URL." });
    }
    const url = new URL(input.data.url);
    url.hash = "";
    if (url.port) {
      return fail(400, {
        error: "Use a feed URL on a standard HTTP or HTTPS port.",
      });
    }
    const id = await subscribeToFeed(url.href);
    if (!id) {
      return fail(409, {
        error:
          "You already follow this feed or have reached the 50-feed limit.",
      });
    }
    redirect(303, `/feeds?feed=${id}`);
  },
  unsubscribe: async ({ request }) => {
    const id = bookmarkId.safeParse((await request.formData()).get("feed"));
    if (!id.success || !await unsubscribeFromFeed(id.data)) {
      return fail(404, { error: "Feed not found." });
    }
    redirect(303, "/feeds");
  },
  mark: async ({ request }) => {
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
  save: async ({ request }) => {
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
      });
      if (bookmark.created) void captureNext();
      return { message: bookmark.message };
    } catch (error) {
      if (isBookmarkCapError(error)) {
        return fail(409, { error: bookmarkCapMessage });
      }
      throw error;
    }
  },
};
