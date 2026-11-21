import { unreadCount } from "#lib/server/bookmarks.ts";
import { showFeedUnreadBadge } from "#lib/server/feed-preferences.ts";
import { feedUnreadCount } from "#lib/server/feeds.ts";
import { withLibraryRead } from "#lib/server/library-db.ts";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = ({ depends, cookies }) => {
  depends("app:unread", "app:feeds");
  return withLibraryRead(async () => ({
    unread: await unreadCount(),
    unreadFeeds: showFeedUnreadBadge(cookies) ? await feedUnreadCount() : null,
  }));
};
