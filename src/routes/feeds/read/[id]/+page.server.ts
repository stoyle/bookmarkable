import { error, fail, redirect } from "@sveltejs/kit";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { feedFolder } from "#lib/feed-folder.ts";
import { feedView } from "#lib/feed-view.ts";
import { feedDay } from "#lib/server/feed-day.ts";
import { layoutForReaderMode } from "#lib/reader-style.ts";
import { readerAssets } from "#lib/reader-assets.ts";
import { feedItemActions } from "#lib/server/feed-item-actions.ts";
import { feedReadingItem } from "#lib/server/feeds.ts";
import {
  allowDirectFeedAssets,
  feedReaderAssets,
  preferredTrackerFiltering,
  saveReaderPreferences,
} from "#lib/server/reader-assets.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async (
  { params, url, depends, cookies },
) => {
  depends("app:feeds");
  const id = bookmarkId.safeParse(params.id);
  if (!id.success) error(404, "Feed item not found.");
  const feed = bookmarkId.safeParse(url.searchParams.get("feed")).data ?? null;
  const folder = feedFolder(url.searchParams.get("folder"));
  const view = feedView(url.searchParams.get("view"));
  const day = view === "today"
    ? feedDay(url.searchParams.get("tz"))
    : undefined;
  const item = await feedReadingItem(id.data, feed, day, folder);
  if (!item) error(404, "Feed item not found.");

  const context = new URLSearchParams();
  if (feed) context.set("feed", feed);
  if (folder) context.set("folder", folder);
  if (view !== "all") context.set("view", view);
  if (day && day.zone !== "UTC") context.set("tz", day.zone);
  const page = Number(url.searchParams.get("page"));
  if (Number.isSafeInteger(page) && page > 1 && page <= 1000) {
    context.set("page", String(page));
  }
  const back = context.size ? `/feeds?${context}` : "/feeds";
  const assetMode = feedReaderAssets(url, cookies);
  const style = layoutForReaderMode(assetMode);
  if (assetMode !== "private") {
    context.set("assets", assetMode);
  }
  return {
    item,
    timeZone: day?.zone,
    back,
    context: context.size ? `?${context}` : "",
    assetMode,
    style,
    fullArticle: url.searchParams.get("article") === "1",
    trackerFiltering: preferredTrackerFiltering(cookies),
    resume: url.searchParams.get("resume") === "1",
  };
};

export const actions: Actions = {
  ...feedItemActions,
  readerAssets: async ({ request, cookies, url }) => {
    const fields = await request.formData();
    const mode = readerAssets(fields.get("mode"));
    const filter = fields.get("filter");
    if (mode === "direct") allowDirectFeedAssets(cookies);
    if (mode) {
      url.searchParams.set("assets", mode);
      url.searchParams.set("article", "1");
    } else if (filter === "on" || filter === "off") {
      saveReaderPreferences(cookies, fields);
    } else return fail(400, { error: "Choose a reader mode." });
    url.searchParams.delete("/readerAssets");
    url.searchParams.delete("style");
    redirect(303, url.pathname + url.search);
  },
};
