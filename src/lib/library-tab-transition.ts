import { libraryDestination } from "./library-url.ts";

export const libraryTabMotion =
  "(max-width: 700px) and (prefers-reduced-motion: no-preference)";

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

export function transitionLibraryTab(
  start: Document["startViewTransition"],
  complete: Promise<void>,
) {
  return new Promise<void>((resume) => {
    try {
      const transition = start(() => {
        resume();
        return complete;
      });
      void transition.ready.catch(() => {});
      void transition.finished.catch(resume);
    } catch {
      resume();
    }
  });
}
