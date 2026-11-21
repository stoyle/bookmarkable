import { Buffer } from "node:buffer";
import { fail, redirect } from "@sveltejs/kit";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { feedView } from "#lib/feed-view.ts";
import { feedDay } from "#lib/server/feed-day.ts";
import { feedItemActions } from "#lib/server/feed-item-actions.ts";
import { parseOpml } from "#lib/server/feed-format.ts";
import {
  validateFeed,
  validateOpmlFeeds,
} from "#lib/server/feed-validation.ts";
import { requestSlots } from "#lib/server/request-slots.ts";
import { subscriptionUrl } from "#lib/server/feed-subscriptions.ts";
import {
  feedInbox,
  feedSubscriptionLimit,
  followedFeedUrls,
  subscribeToFeeds,
  unsubscribeFromFeed,
} from "#lib/server/feeds.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ url, depends }) => {
  depends("app:feeds");
  const feed = bookmarkId.safeParse(url.searchParams.get("feed")).data ?? null;
  const view = feedView(url.searchParams.get("view"));
  const day = view === "today"
    ? feedDay(url.searchParams.get("tz"))
    : undefined;
  const requested = Number(url.searchParams.get("page"));
  const page = Number.isSafeInteger(requested)
    ? Math.min(Math.max(requested, 1), 1000)
    : 1;
  const inbox = await feedInbox(feed, view, page, day);
  if (feed && !inbox.subscriptions.some(({ id }) => id === feed)) {
    const context = new URLSearchParams();
    if (view !== "all") context.set("view", view);
    if (day && day.zone !== "UTC") context.set("tz", day.zone);
    redirect(303, context.size ? `/feeds?${context}` : "/feeds");
  }
  return { ...inbox, feed, view, page, timeZone: day?.zone };
};

const validationSlot = requestSlots(2);

export const actions: Actions = {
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
