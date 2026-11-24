import {
  libraryDestination,
  libraryUrl,
  readLibraryFilters,
} from "./library-url.ts";

function primaryTab(url: URL) {
  if (url.pathname === "/feeds") return "feeds";
  if (url.pathname !== "/") return;
  const view = libraryDestination(url);
  if (view === "queue" || view === "library") return view;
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
    return { tab, path: libraryUrl(readLibraryFilters(url.searchParams)) };
  }
  const query = new URLSearchParams(url.search);
  query.sort();
  return { tab, path: query.size ? `/feeds?${query}` : "/feeds" };
}
