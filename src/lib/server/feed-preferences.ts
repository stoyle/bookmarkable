import type { Cookies } from "@sveltejs/kit";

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
