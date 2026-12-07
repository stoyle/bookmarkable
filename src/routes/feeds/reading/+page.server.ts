import { redirect } from "@sveltejs/kit";
import { feedReadingView } from "#lib/server/feed-reading-view.ts";
import { feedItemActions } from "#lib/server/feed-item-actions.ts";
import { feedReadingBatch } from "#lib/server/feeds.ts";
import { preferredReaderAssets } from "#lib/server/reader-assets.ts";
import type { Actions, PageServerLoad } from "./$types";

export const actions: Actions = { save: feedItemActions.save };

export const load: PageServerLoad = async ({ url, cookies, locals }) => {
  const { scope, context, resumed, back } = feedReadingView(url);
  if (!resumed) redirect(307, `/feeds/reading?${context}`);
  return {
    batch: await feedReadingBatch(
      scope,
      0,
      preferredReaderAssets(cookies) !== "private",
    ),
    context,
    back,
    status: scope.status,
    timeZone: scope.day?.zone,
    accountId: locals.account?.id,
  };
};
