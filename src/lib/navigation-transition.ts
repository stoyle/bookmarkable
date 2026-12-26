export const mobileNavigationMotion =
  "(max-width: 700px) and (prefers-reduced-motion: no-preference)";

export function transitionNavigation(
  start: Document["startViewTransition"],
  complete: Promise<void>,
  finished?: () => void,
) {
  return new Promise<void>((resume) => {
    function fallback() {
      resume();
      finished?.();
    }
    try {
      const transition = start(() => {
        resume();
        return complete;
      });
      void transition.ready.catch(() => {});
      void transition.finished.then(finished, fallback);
    } catch {
      fallback();
    }
  });
}

export function readerDirection(
  from: URL | undefined,
  to: URL | undefined,
  previous: string | null,
  next: string | null,
) {
  if (
    !from ||
    !to ||
    from.origin !== to.origin ||
    from.pathname === to.pathname
  )
    return;
  if (next && new URL(next, from).href === to.href) return "next";
  if (previous && new URL(previous, from).href === to.href) return "previous";
}
