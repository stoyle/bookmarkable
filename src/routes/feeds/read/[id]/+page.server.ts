import { listSpan } from "#lib/list-window.ts";
import { error, redirect } from "@sveltejs/kit";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { feedFolder } from "#lib/feed-folder.ts";
import {
  readFeedFilters,
  readFeedTopic,
  setFeedFilters,
} from "#lib/feed-view.ts";
import { feedDateRange } from "#lib/server/feed-day.ts";
import { layoutForReaderMode } from "#lib/reader-style.ts";
import { feedItemActions } from "#lib/server/feed-item-actions.ts";
import { feedReadingItem } from "#lib/server/feeds.ts";
import {
  changeFeedReaderAssets,
  feedReaderAssets,
  preferredTrackerFiltering,
} from "#lib/server/reader-assets.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({
  params,
  url,
  depends,
  cookies,
}) => {
  depends("app:feeds", "app:library");
  const id = bookmarkId.safeParse(params.id);
  if (!id.success) error(404, "Feed item not found.");
  const feed = bookmarkId.safeParse(url.searchParams.get("feed")).data ?? null;
  const folder = feedFolder(url.searchParams.get("folder"));
  const { status, date } = readFeedFilters(url.searchParams);
  const hidden = url.searchParams.get("hidden") === "1";
  const topic = feed ? readFeedTopic(url.searchParams.get("topic")) : null;
  const timestamp = Number(url.searchParams.get("listAt"));
  const now = Date.now();
  if (!Number.isSafeInteger(timestamp) || timestamp <= 0 || timestamp > now) {
    const query = new URLSearchParams(url.search);
    query.set("listAt", String(now));
    query.set("listAnchor", id.data);
    redirect(307, `${url.pathname}?${query}`);
  }
  const listedAt = new Date(timestamp);
  const anchor =
    bookmarkId.safeParse(url.searchParams.get("listAnchor")).data ?? null;
  const day = feedDateRange(
    date,
    url.searchParams.get("tz"),
    Temporal.Instant.fromEpochMilliseconds(timestamp),
  );
  const item = await feedReadingItem(
    id.data,
    feed,
    day,
    folder,
    status,
    topic,
    listedAt,
    anchor,
    hidden,
  );
  if (!item) error(404, "Feed item not found.");

  const context = new URLSearchParams();
  if (feed) context.set("feed", feed);
  if (folder) context.set("folder", folder);
  if (topic) context.set("topic", topic);
  setFeedFilters(context, status, date);
  if (hidden) context.set("hidden", "1");
  if (day && day.zone !== "UTC") context.set("tz", day.zone);
  const page = Number(url.searchParams.get("page"));
  if (Number.isSafeInteger(page) && page > 1 && page <= 1000) {
    context.set("page", String(page));
  }
  const span = listSpan(url.searchParams);
  if (span > 1) context.set("span", String(span));
  const reading = bookmarkId.safeParse(url.searchParams.get("reading")).data;
  const backToFeeds = context.size ? `/feeds?${context}` : "/feeds";
  const position =
    item.list_position && item.list_total
      ? { index: item.list_position, total: item.list_total }
      : null;
  context.set("listAt", String(timestamp));
  const back = reading
    ? `/feeds/reading?${context}#item-${reading}`
    : backToFeeds;
  if (reading) context.set("reading", reading);
  if (anchor) context.set("listAnchor", anchor);
  const assetMode = feedReaderAssets(url, cookies);
  const style = layoutForReaderMode(assetMode);
  if (assetMode !== "private") {
    context.set("assets", assetMode);
  }
  return {
    item,
    status,
    position,
    timeZone: day?.zone,
    back,
    reading: Boolean(reading),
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
  readerAssets: changeFeedReaderAssets,
};
