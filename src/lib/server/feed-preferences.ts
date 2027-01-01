import type { Cookies } from "@sveltejs/kit";
import { bookmarkId } from "../bookmark-input.ts";
import { feedDateRange } from "./feed-day.ts";
import { feedFolder } from "../feed-folder.ts";
import { feedFilterQuery, readFeedFilters } from "../feed-view.ts";

function feedSelection(params: URLSearchParams) {
  const feed = bookmarkId.safeParse(params.get("feed")).data ?? null;
  return {
    ...readFeedFilters(params),
    feed,
    folder: feed ? null : feedFolder(params.get("folder")),
    timeZone: params.get("tz") ?? undefined,
  };
}

export function savedFeedFilters(saved?: string) {
  return feedFilterQuery(feedSelection(new URLSearchParams(saved)));
}

export function feedBadgeScope(url: URL, saved?: string) {
  // The inbox URL can change before the displayed selection is saved. Hidden
  // items and topics are temporary views and don't replace the saved scope.
  const params =
    url.pathname === "/feeds" &&
    url.search &&
    url.searchParams.get("hidden") !== "1"
      ? url.searchParams
      : new URLSearchParams(saved);
  const { feed, folder, date, timeZone } = feedSelection(params);
  return { feed, folder, day: feedDateRange(date, timeZone ?? null) };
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
