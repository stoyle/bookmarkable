import type { Cookies } from "@sveltejs/kit";
import { bookmarkId } from "../bookmark-input.ts";
import { feedFolder } from "../feed-folder.ts";
import { feedFilterQuery, readFeedFilters } from "../feed-view.ts";

export function savedFeedFilters(saved?: string) {
  const params = new URLSearchParams(saved);
  return feedFilterQuery({
    ...readFeedFilters(params),
    feed: bookmarkId.safeParse(params.get("feed")).data,
    folder: feedFolder(params.get("folder")),
    timeZone: params.get("tz") ?? undefined,
  });
}

const unreadBadgeCookie = "bookmarkable-feed-unread-badge";

export function showFeedUnreadBadge(cookies: Pick<Cookies, "get">) {
  return cookies.get(unreadBadgeCookie) !== "off";
}

export function setFeedUnreadBadge(
  cookies: Pick<Cookies, "set">,
  value: "on" | "off",
) {
  cookies.set(unreadBadgeCookie, value, {
    path: "/",
    maxAge: 365 * 24 * 60 * 60,
    sameSite: "lax",
  });
}
