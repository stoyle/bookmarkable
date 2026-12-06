import { fail } from "@sveltejs/kit";
import { popularFeed, popularFeedTopic } from "#lib/popular-feeds.ts";
import { verifyFeedForAccount } from "#lib/server/feed-validation.ts";
import {
  feedSubscriptionLimit,
  followedFeedUrls,
  subscribeToFeeds,
} from "#lib/server/feeds.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ url, depends }) => {
  depends("app:feeds");
  const followed = await followedFeedUrls();
  return {
    topic: popularFeedTopic(url.searchParams.get("topic")),
    followed,
    limitReached: followed.size >= feedSubscriptionLimit,
    limit: feedSubscriptionLimit,
  };
};

export const actions: Actions = {
  follow: async ({ request, locals }) => {
    const feed = popularFeed((await request.formData()).get("url"));
    if (!feed) return fail(400, { error: "Choose a feed from the catalog." });
    if (!locals.account) {
      return fail(401, { error: "Sign in to follow feeds." });
    }
    const followed = await followedFeedUrls();
    if (followed.has(feed.url)) {
      return { message: `You already follow ${feed.name}.` };
    }
    const limitError = `You can follow up to ${feedSubscriptionLimit} feeds.`;
    if (followed.size >= feedSubscriptionLimit) {
      return fail(409, { error: limitError });
    }
    const result = await verifyFeedForAccount(
      locals.account.id,
      feed.url,
      request.signal,
      false,
    );
    if ("busy" in result) {
      return fail(429, {
        error: "Feed verification is busy. Try again shortly.",
      });
    }
    if (!result.feeds) return fail(422, { error: result.error });
    const { inserted, existing } = await subscribeToFeeds(result.feeds);
    if (inserted.length) {
      return { added: true, message: `Following ${feed.name}.` };
    }
    if (existing) return { message: `You already follow ${feed.name}.` };
    return fail(409, { error: limitError });
  },
};
