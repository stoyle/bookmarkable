import { dev } from "$app/env";
import { env } from "node:process";
import { unreadContactCount } from "#lib/server/contact-messages.ts";
import { unreadCount } from "#lib/server/bookmarks.ts";
import { deploymentMetadata } from "#lib/server/deployment.ts";
import { showFeedUnreadBadge } from "#lib/server/feed-preferences.ts";
import { feedUnreadCount } from "#lib/server/feeds.ts";
import { withLibraryRead } from "#lib/server/library-db.ts";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = async ({ depends, cookies, locals }) => {
  depends("app:unread", "app:feeds");
  const readingCounts = await withLibraryRead(async () => ({
    unread: await unreadCount(),
    unreadFeeds: showFeedUnreadBadge(cookies) ? await feedUnreadCount() : null,
  }));
  return {
    ...readingCounts,
    deployment: dev
      ? null
      : deploymentMetadata(
          env.BOOKMARKABLE_GIT_SHA,
          env.BOOKMARKABLE_DEPLOYED_AT,
        ),
    unreadContacts:
      locals.account?.role === "admin" ? await unreadContactCount() : null,
  };
};
