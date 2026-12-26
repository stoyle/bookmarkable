import { listSpan } from "#lib/list-window.ts";
import { keepFeedItemVisible } from "#lib/server/feed-hide-rules.ts";
import { fail, redirect } from "@sveltejs/kit";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { feedFolder } from "#lib/feed-folder.ts";
import {
  feedFilterCookie,
  readFeedFilters,
  readFeedTopic,
  setFeedFilters,
  unreadDestinations,
} from "#lib/feed-view.ts";
import { feedDateRange } from "#lib/server/feed-day.ts";
import {
  savedFeedFilters,
  setFeedUnreadBadge,
  showFeedUnreadBadge,
} from "#lib/server/feed-preferences.ts";
import { feedItemActions } from "#lib/server/feed-item-actions.ts";
import { verifyFeedForAccount } from "#lib/server/feed-validation.ts";
import {
  preferredReaderAssets,
  preferredTrackerFiltering,
  saveReaderPreferences,
} from "#lib/server/reader-assets.ts";
import { subscriptionUrl } from "#lib/server/feed-subscriptions.ts";
import {
  feedInbox,
  feedRefreshSlot,
  feedSubscriptionLimit,
  feedUnreadCount,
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
  if (!url.search) {
    const saved = savedFeedFilters(cookies.get(feedFilterCookie));
    if (saved) redirect(307, `/feeds?${saved}`);
  }
  const listedAt = Date.now();
  depends("app:feeds", "app:library");
  const { feed, status, date, day, folder, topic, hidden } = feedSelection(url);
  const requested = Number(url.searchParams.get("page"));
  const page = Number.isSafeInteger(requested)
    ? Math.min(Math.max(requested, 1), 1000)
    : 1;
  const span = listSpan(url.searchParams);
  const inbox = await feedInbox(
    feed,
    status,
    page,
    day,
    folder,
    topic,
    hidden,
    span,
  );
  const missingFeed =
    feed && !inbox.subscriptions.some(({ id }) => id === feed);
  const missingFolder =
    folder &&
    folder !== "unfiled" &&
    !inbox.folders.some(({ id }) => id === folder);
  if (
    missingFeed ||
    missingFolder ||
    (url.searchParams.has("topic") &&
      (!topic || !inbox.topics.some((choice) => choice.topic === topic)))
  ) {
    const context = new URLSearchParams();
    if (feed && !missingFeed) context.set("feed", feed);
    if (folder && !missingFolder) context.set("folder", folder);
    setFeedFilters(context, status, date);
    if (hidden) context.set("hidden", "1");
    if (day && day.zone !== "UTC") context.set("tz", day.zone);
    // A bare /feeds would restore the same deleted feed or folder again.
    if (!context.size) context.set("view", "unread");
    redirect(303, `/feeds?${context}`);
  }
  const empty = !hidden && !inbox.items.length && !inbox.matchingCount;
  const more =
    empty && (feed || folder)
      ? unreadDestinations(inbox.subscriptions, inbox.folders, {
          feed,
          folder,
          date,
          zone: day?.zone,
        })
      : [];
  if (empty && day && !more.length) {
    const count = await feedUnreadCount();
    if (count) {
      more.push({
        label: "All feeds, any date",
        count,
        href: "/feeds?view=unread",
      });
    }
  }
  return {
    ...inbox,
    span,
    more,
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

export const actions: Actions = {
  visibility: async ({ request }) => {
    const fields = await request.formData();
    const item = bookmarkId.safeParse(fields.get("item"));
    const visible = fields.get("visible");
    if (!item.success || (visible !== "yes" && visible !== "rules")) {
      return fail(400, { error: "Choose a feed item." });
    }
    if (!(await keepFeedItemVisible(item.data, visible === "yes"))) {
      return fail(404, { error: "Feed item not found." });
    }
    return {
      message:
        visible === "yes"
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
    const target =
      requested === null ? feed : bookmarkId.safeParse(requested).data;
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
        "manual",
      );
      if (signal.aborted && !result.checked) {
        return fail(504, {
          error: "The feed check timed out. Try again shortly.",
        });
      }
      if (!result.checked) {
        return {
          refreshMessage: result.subscribed
            ? "No feeds checked. Feeds checked in the last two minutes are skipped."
            : "Add a feed before checking.",
        };
      }
      const checked = `Checked ${result.checked} ${
        result.checked === 1 ? "feed" : "feeds"
      }.`;
      const failed = result.failed
        ? ` ${result.failed} could not refresh.`
        : "";
      const timedOut = signal.aborted
        ? " The check timed out before it finished."
        : "";
      return { refreshMessage: checked + failed + timedOut };
    } finally {
      release();
    }
  },

  markAll: async ({ url }) => {
    const { feed, status, date, day, folder, topic, hidden } =
      feedSelection(url);
    if (hidden) {
      return fail(400, { error: "Open Feeds to mark visible items read." });
    }
    if (url.searchParams.has("feed") && !feed) {
      return fail(400, { error: "Choose a valid feed." });
    }
    const requestedView = url.searchParams.get("view");
    if (
      requestedView !== null &&
      requestedView !== status &&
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
    const marked =
      status === "read"
        ? 0
        : await markAllFeedItemsRead(feed, day, folder, topic);
    if (Number(url.searchParams.get("page")) > 1) {
      url.searchParams.delete("/markAll");
      url.searchParams.delete("page");
      url.searchParams.delete("span");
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
      message:
        value === "on"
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
    const result = await verifyFeedForAccount(
      locals.account.id,
      url,
      request.signal,
      true,
    );
    if ("busy" in result) {
      return fail(429, {
        error: "Feed verification is busy. Try again shortly.",
        add: true,
        sourceUrl: url,
      });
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
        error: `You already follow this feed or have reached the ${feedSubscriptionLimit}-feed limit.`,
        add: true,
        sourceUrl: url,
      });
    }
    redirect(303, `/feeds?feed=${id}`);
  },
  unsubscribe: async ({ request }) => {
    const id = bookmarkId.safeParse((await request.formData()).get("feed"));
    if (!id.success || !(await unsubscribeFromFeed(id.data))) {
      return fail(404, { error: "Feed not found." });
    }
    redirect(303, "/feeds");
  },
  ...feedItemActions,
};
