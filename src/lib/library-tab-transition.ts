import { listSpan } from "./list-window.ts";
import { libraryDestination, libraryReturn } from "./library-url.ts";

function primaryTab(url: URL) {
  if (url.pathname === "/feeds") return "feeds";
  const view = libraryDestination(url);
  if (view === "queue" || view === "library" || view === "starred") return view;
}

export function changesPrimaryTab(from?: URL, to?: URL) {
  if (!from || !to || from.origin !== to.origin) return false;
  const previous = primaryTab(from);
  const next = primaryTab(to);
  return Boolean(previous && next && previous !== next);
}

export function primaryTabPositionKey(url: URL) {
  const tab = primaryTab(url);
  if (!tab) return;
  if (tab !== "feeds") {
    return { tab, path: libraryReturn(url.pathname + url.search) };
  }
  const query = new URLSearchParams(url.search);
  query.sort();
  return { tab, path: query.size ? `/feeds?${query}` : "/feeds" };
}

// Restore a deep scroll only when the tab would open the same filters.
// The feed cookie already remembers the feed, folder, status and date.
export function tabWindowHref(href: string, previous?: URL) {
  if (!previous || listSpan(previous.searchParams) === 1) return href;
  const query = new URLSearchParams(previous.search);
  if (href === "/feeds") {
    if (
      previous.pathname !== href || query.has("hidden") || query.has("topic")
    ) return href;
  } else {
    query.delete("page");
    query.delete("span");
    if (libraryReturn(previous.pathname + "?" + query) !== href) return href;
  }
  return previous.pathname + previous.search;
}
