import { Buffer } from "node:buffer";
import { fail, redirect } from "@sveltejs/kit";
import { bookmarkId } from "#lib/bookmark-input.ts";
import {
  bookmarkCapMessage,
  isBookmarkCapError,
} from "#lib/server/bookmark-cap.ts";
import { saveBookmark } from "#lib/server/bookmarks.ts";
import { captureNext } from "#lib/server/capture.ts";
import { parseOpml } from "#lib/server/feed-format.ts";
import { subscriptionUrl } from "#lib/server/feed-subscriptions.ts";
import {
  feedInbox,
  feedSubscriptionLimit,
  findFeedItem,
  markFeedItem,
  subscribeToFeed,
  subscribeToFeeds,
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
    const url = subscriptionUrl(fields.get("url"));
    if (!url) {
      return fail(400, {
        error:
          "Enter an RSS or Atom URL using HTTP or HTTPS on a standard port.",
        add: true,
      });
    }
    const id = await subscribeToFeed(url);
    if (!id) {
      return fail(409, {
        error:
          `You already follow this feed or have reached the ${feedSubscriptionLimit}-feed limit.`,
        add: true,
      });
    }
    redirect(303, `/feeds?feed=${id}`);
  },
  importOpml: async ({ request }) => {
    const file = (await request.formData()).get("file");
    if (!(file instanceof File) || !file.size) {
      return fail(400, { error: "Choose an OPML file.", opml: true });
    }
    if (file.size > 512 * 1024) {
      return fail(413, {
        error: "Choose an OPML file no larger than 512 KiB.",
        opml: true,
      });
    }
    let list;
    try {
      list = parseOpml(Buffer.from(await file.arrayBuffer()));
    } catch {
      return fail(400, { error: "Could not read this OPML file.", opml: true });
    }
    if (!list.feeds.length) {
      return fail(400, {
        error: "The OPML file contains no valid feed URLs.",
        opml: true,
      });
    }
    const { inserted, existing, overLimit } = await subscribeToFeeds(
      list.feeds,
    );
    const duplicates = existing + list.repeated;
    const skipped = [
      duplicates ? `${duplicates} already followed or repeated` : "",
      list.invalid ? `${list.invalid} with invalid URLs` : "",
      overLimit
        ? `${overLimit} over the ${feedSubscriptionLimit}-feed limit`
        : "",
    ].filter(Boolean);
    return {
      message:
        `Imported ${inserted.length} ${
          inserted.length === 1 ? "feed" : "feeds"
        }.` +
        (skipped.length ? ` Skipped ${skipped.join(", ")}.` : ""),
    };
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
