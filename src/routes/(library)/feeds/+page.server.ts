import { keepFeedItemVisible } from "#lib/server/feed-hide-rules.ts";
import { Buffer } from "node:buffer";
import { fail, redirect } from "@sveltejs/kit";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { feedFolder } from "#lib/feed-folder.ts";
import { opmlFileError } from "#lib/import-file.ts";
import {
  readFeedFilters,
  readFeedTopic,
  setFeedFilters,
} from "#lib/feed-view.ts";
import { feedDateRange } from "#lib/server/feed-day.ts";
import {
  setFeedUnreadBadge,
  showFeedUnreadBadge,
} from "#lib/server/feed-preferences.ts";
import { feedItemActions } from "#lib/server/feed-item-actions.ts";
import { parseOpml } from "#lib/server/feed-format.ts";
import {
  validateFeed,
  validateOpmlFeeds,
} from "#lib/server/feed-validation.ts";
import {
  preferredReaderAssets,
  preferredTrackerFiltering,
  saveReaderPreferences,
} from "#lib/server/reader-assets.ts";
import { requestSlots } from "#lib/server/request-slots.ts";
import { subscriptionUrl } from "#lib/server/feed-subscriptions.ts";
import {
  feedInbox,
  feedRefreshSlot,
  feedSubscriptionLimit,
  followedFeedUrls,
  markAllFeedItemsRead,
  refreshDueFeeds,
  subscribeToFeeds,
  unsubscribeFromFeed,
} from "#lib/server/feeds.ts";
import type { Actions, PageServerLoad } from "./$types";

function feedSelection(url: URL) {
  const feed = bookmarkId.safeParse(url.searchParams.get("feed")).data ?? null;
  const { status, date } = readFeedFilters(url.searchParams);
  return {
    feed,
    folder: feedFolder(url.searchParams.get("folder")),
    status,
    date,
    hidden: url.searchParams.get("hidden") === "1",
    topic: feed ? readFeedTopic(url.searchParams.get("topic")) : null,
    day: feedDateRange(date, url.searchParams.get("tz")),
  };
}

export const load: PageServerLoad = async ({ url, depends, cookies }) => {
  const listedAt = Date.now();
  depends("app:feeds", "app:library");
  const { feed, status, date, day, folder, topic, hidden } = feedSelection(url);
  const requested = Number(url.searchParams.get("page"));
  const page = Number.isSafeInteger(requested)
    ? Math.min(Math.max(requested, 1), 1000)
    : 1;
  const inbox = await feedInbox(feed, status, page, day, folder, topic, hidden);
  const missingFeed = feed &&
    !inbox.subscriptions.some(({ id }) => id === feed);
  const missingFolder = folder && folder !== "unfiled" &&
    !inbox.folders.some(({ id }) => id === folder);
  if (
    missingFeed || missingFolder ||
    (url.searchParams.has("topic") &&
      (!topic || !inbox.topics.some((choice) => choice.topic === topic)))
  ) {
    const context = new URLSearchParams();
    if (feed && !missingFeed) context.set("feed", feed);
    if (folder && !missingFolder) context.set("folder", folder);
    setFeedFilters(context, status, date);
    if (hidden) context.set("hidden", "1");
    if (day && day.zone !== "UTC") context.set("tz", day.zone);
    redirect(303, context.size ? `/feeds?${context}` : "/feeds");
  }
  return {
    ...inbox,
    hidden,
    listedAt,
    feed,
    folder,
    status,
    date,
    topic,
    page,
    timeZone: day?.zone,
    showUnreadBadge: showFeedUnreadBadge(cookies),
    assetMode: preferredReaderAssets(cookies),
    trackerFiltering: preferredTrackerFiltering(cookies),
  };
};

const validationSlot = requestSlots(2);

export const actions: Actions = {
  visibility: async ({ request }) => {
    const fields = await request.formData();
    const item = bookmarkId.safeParse(fields.get("item"));
    const visible = fields.get("visible");
    if (!item.success || (visible !== "yes" && visible !== "rules")) {
      return fail(400, { error: "Choose a feed item." });
    }
    if (!await keepFeedItemVisible(item.data, visible === "yes")) {
      return fail(404, { error: "Feed item not found." });
    }
    return {
      message: visible === "yes"
        ? "Item shown in Feeds."
        : "Hide rules apply to this item again.",
    };
  },

  readerAssets: async ({ cookies, request, url }) => {
    if (!saveReaderPreferences(cookies, await request.formData())) {
      return fail(400, { error: "Choose a reader privacy setting." });
    }
    url.searchParams.delete("/readerAssets");
    redirect(303, url.pathname + url.search);
  },

  refresh: async ({ request, url, locals }) => {
    if (!locals.account) {
      return fail(401, { error: "Sign in to refresh feeds." });
    }
    const { feed, folder } = feedSelection(url);
    const requested = (await request.formData()).get("feed");
    const target = requested === null
      ? feed
      : bookmarkId.safeParse(requested).data;
    if (target === undefined) {
      return fail(400, { error: "Choose a valid feed." });
    }
    const release = feedRefreshSlot(locals.account.id);
    if (!release) {
      return fail(429, {
        error: "A feed check is already running. Try again shortly.",
      });
    }
    try {
      const signal = AbortSignal.any([
        request.signal,
        AbortSignal.timeout(40_000),
      ]);
      const result = await refreshDueFeeds(
        signal,
        undefined,
        { feed: target, folder },
      );
      if (signal.aborted) {
        return fail(504, {
          error: "The feed check timed out. Try again shortly.",
        });
      }
      if (!result.checked) {
        return {
          refreshMessage: target
            ? "Feed checks are at least two minutes apart. Try again shortly."
            : "No feeds are due for a check.",
        };
      }
      return {
        refreshMessage: result.failed
          ? `Checked ${result.checked} ${
            result.checked === 1 ? "feed" : "feeds"
          }. ${result.failed} could not refresh.`
          : `Checked ${result.checked} ${
            result.checked === 1 ? "feed" : "feeds"
          }.`,
      };
    } finally {
      release();
    }
  },

  markAll: async ({ url }) => {
    const { feed, status, date, day, folder, topic, hidden } = feedSelection(
      url,
    );
    if (hidden) {
      return fail(400, { error: "Open Feeds to mark visible items read." });
    }
    if (url.searchParams.has("feed") && !feed) {
      return fail(400, { error: "Choose a valid feed." });
    }
    const requestedView = url.searchParams.get("view");
    if (
      requestedView !== null && requestedView !== status &&
      requestedView !== "today"
    ) {
      return fail(400, { error: "Choose a valid feed view." });
    }
    const requestedDate = url.searchParams.get("date");
    if (requestedDate !== null && requestedDate !== date) {
      return fail(400, { error: "Choose a valid feed date filter." });
    }
    if (url.searchParams.has("folder") && !folder) {
      return fail(400, { error: "Choose a valid folder." });
    }
    if (url.searchParams.has("topic") && !topic) {
      return fail(400, { error: "Choose a valid feed topic." });
    }
    const marked = status === "read"
      ? 0
      : await markAllFeedItemsRead(feed, day, folder, topic);
    if (Number(url.searchParams.get("page")) > 1) {
      url.searchParams.delete("/markAll");
      url.searchParams.delete("page");
      redirect(303, url.pathname + url.search);
    }
    return {
      message: marked
        ? `Marked ${marked} ${marked === 1 ? "item" : "items"} as read.`
        : "No unread items in this view.",
    };
  },
  unreadBadge: async ({ request, cookies }) => {
    const value = (await request.formData()).get("badge");
    if (value !== "on" && value !== "off") {
      return fail(400, { error: "Choose whether to show the unread count." });
    }
    setFeedUnreadBadge(cookies, value);
    return {
      message: value === "on"
        ? "Sidebar unread count shown."
        : "Sidebar unread count hidden.",
    };
  },
  subscribe: async ({ request, locals }) => {
    const fields = await request.formData();
    const url = subscriptionUrl(fields.get("url"));
    if (!url) {
      return fail(400, {
        error:
          "Paste a complete HTTP or HTTPS URL for a feed or website. Use the default port.",
        add: true,
      });
    }
    if (!locals.account) {
      return fail(401, { error: "Sign in to follow feeds.", add: true });
    }
    const release = validationSlot(locals.account.id);
    if (!release) {
      return fail(429, {
        error: "Feed verification is busy. Try again shortly.",
        add: true,
        sourceUrl: url,
      });
    }
    let result;
    try {
      result = await validateFeed(
        url,
        AbortSignal.any([request.signal, AbortSignal.timeout(16_000)]),
        true,
      );
    } finally {
      release();
    }
    if (!result.feeds) {
      return fail(422, { error: result.error, add: true, sourceUrl: url });
    }
    if (result.feeds.length > 1) {
      return { choices: result.feeds, add: true, sourceUrl: url };
    }
    const { inserted } = await subscribeToFeeds(result.feeds);
    const id = inserted[0]?.id;
    if (!id) {
      return fail(409, {
        error:
          `You already follow this feed or have reached the ${feedSubscriptionLimit}-feed limit.`,
        add: true,
        sourceUrl: url,
      });
    }
    redirect(303, `/feeds?feed=${id}`);
  },
  importOpml: async ({ request, locals }) => {
    const files = (await request.formData().catch(() => null))?.getAll("file");
    const file = files?.[0];
    if (files?.length !== 1 || !(file instanceof File)) {
      return fail(400, { error: "Choose one OPML file.", opml: true });
    }
    const invalid = opmlFileError(file);
    if (invalid) {
      return fail(invalid.status, { error: invalid.message, opml: true });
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
    if (!locals.account) {
      return fail(401, { error: "Sign in to follow feeds.", opml: true });
    }
    const known = await followedFeedUrls();
    const fresh = list.feeds.filter(({ url }) => !known.has(url));
    const slots = Math.max(0, feedSubscriptionLimit - known.size);
    const release = validationSlot(locals.account.id);
    if (!release) {
      return fail(429, {
        error: "Feed verification is busy. Try again shortly.",
        opml: true,
      });
    }
    let validation;
    try {
      validation = await validateOpmlFeeds(
        fresh,
        AbortSignal.any([request.signal, AbortSignal.timeout(40_000)]),
        slots,
      );
    } finally {
      release();
    }
    const { verified, issues, unchecked } = validation;
    const { inserted, existing, overLimit } = await subscribeToFeeds(verified);
    const duplicates = existing + list.repeated + list.feeds.length -
      fresh.length;
    const timeLimit = verified.length < slots ? unchecked : 0;
    const full = overLimit + unchecked - timeLimit;
    const skipped = [
      duplicates ? `${duplicates} already followed or repeated` : "",
      list.invalid ? `${list.invalid} with invalid URLs` : "",
      issues.length ? `${issues.length} could not be verified` : "",
      timeLimit ? `${timeLimit} not checked before verification timed out` : "",
      full ? `${full} over the ${feedSubscriptionLimit}-feed limit` : "",
    ].filter(Boolean);
    return {
      message:
        `Imported ${inserted.length} ${
          inserted.length === 1 ? "feed" : "feeds"
        }.` +
        (skipped.length ? ` Skipped ${skipped.join(", ")}.` : ""),
      issues,
      opml: true,
    };
  },
  unsubscribe: async ({ request }) => {
    const id = bookmarkId.safeParse((await request.formData()).get("feed"));
    if (!id.success || !await unsubscribeFromFeed(id.data)) {
      return fail(404, { error: "Feed not found." });
    }
    redirect(303, "/feeds");
  },
  ...feedItemActions,
};
