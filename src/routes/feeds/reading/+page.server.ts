import { redirect } from "@sveltejs/kit";
import { readFeedFilters, unreadDestinations } from "#lib/feed-view.ts";
import { listFeedFolders } from "#lib/server/feed-folders.ts";
import { feedReadingView } from "#lib/server/feed-reading-view.ts";
import { feedItemActions } from "#lib/server/feed-item-actions.ts";
import { feedReadingBatch, listFeedSubscriptions } from "#lib/server/feeds.ts";
import { preferredReaderAssets } from "#lib/server/reader-assets.ts";
import type { Actions, PageServerLoad } from "./$types";

export const actions: Actions = { save: feedItemActions.save };

export const load: PageServerLoad = async ({ url, cookies, locals }) => {
  const { scope, context, resumed, back } = feedReadingView(url);
  if (!resumed) redirect(307, `/feeds/reading?${context}`);
  const scoped = scope.feed || scope.folder;
  const [batch, subscriptions, folders] = await Promise.all([
    feedReadingBatch(scope, 0, preferredReaderAssets(cookies) !== "private"),
    scoped ? listFeedSubscriptions({ day: scope.day }) : [],
    scoped ? listFeedFolders() : [],
  ]);
  return {
    more: unreadDestinations(
      subscriptions,
      folders,
      {
        ...scope,
        date: readFeedFilters(url.searchParams).date,
        zone: scope.day?.zone,
      },
    ),
    batch,
    context,
    back,
    status: scope.status,
    timeZone: scope.day?.zone,
    accountId: locals.account?.id,
  };
};
