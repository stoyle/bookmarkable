import { afterNavigate, onNavigate } from "$app/navigation";
import {
  mobileNavigationMotion,
  readerDirection,
  transitionNavigation,
} from "./navigation-transition.ts";

export function animateReaderNeighbors(
  neighbors: () => { previous: string | null; next: string | null } | undefined,
) {
  afterNavigate(() => {
    document.dispatchEvent(new Event("bookmarkable-reader-arrived"));
  });
  let turn = 0;
  onNavigate(({ from, to, complete }) => {
    if (
      !document.startViewTransition ||
      !matchMedia(mobileNavigationMotion).matches
    ) return;
    const links = neighbors();
    if (!links) return;
    const direction = readerDirection(
      from?.url,
      to?.url,
      links.previous,
      links.next,
    );
    if (!direction) return;

    const root = document.documentElement;
    const current = ++turn;
    root.dataset.readerTurn = direction;
    return transitionNavigation(
      document.startViewTransition.bind(document),
      complete,
      () => {
        if (turn === current) delete root.dataset.readerTurn;
      },
    );
  });
}
