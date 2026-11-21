import { error } from "@sveltejs/kit";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { feedItemActions } from "#lib/server/feed-item-actions.ts";
import { feedReadingItem } from "#lib/server/feeds.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params, url, depends }) => {
  depends("app:feeds");
  const id = bookmarkId.safeParse(params.id);
  if (!id.success) error(404, "Feed item not found.");
  const feed = bookmarkId.safeParse(url.searchParams.get("feed")).data ?? null;
  const item = await feedReadingItem(id.data, feed);
  if (!item) error(404, "Feed item not found.");

  const context = new URLSearchParams();
  if (feed) context.set("feed", feed);
  if (url.searchParams.get("view") === "unread") context.set("view", "unread");
  const page = Number(url.searchParams.get("page"));
  if (Number.isSafeInteger(page) && page > 1 && page <= 1000) {
    context.set("page", String(page));
  }
  return { item, context: context.size ? `?${context}` : "" };
};

export const actions: Actions = feedItemActions;
