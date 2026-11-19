import { unreadCount } from "#lib/server/bookmarks.ts";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = async ({ depends }) => {
  depends("app:unread");
  return { unread: await unreadCount() };
};
