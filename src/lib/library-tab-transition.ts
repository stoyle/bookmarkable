import { libraryDestination } from "./library-url.ts";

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
