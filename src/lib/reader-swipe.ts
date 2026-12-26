export type ReaderSwipeDirection = "previous" | "next";
export const readerFrameSwipeEvent = "bookmarkable-reader-swipe";

type Swipe = {
  identifier: number;
  x: number;
  y: number;
  started: number;
  scrollY: number;
  direction?: ReaderSwipeDirection;
};

// The Original reader's nonced bridge also runs this function in its frame.
// Keep it self-contained so its serialized source needs no module imports.
export function readerSwipe(
  node: HTMLElement,
  navigate: (direction: ReaderSwipeDirection) => boolean,
) {
  const document = node.ownerDocument;
  const view = document.defaultView ?? window;
  // Leave Safari's native history gesture available at either screen edge.
  const edge = 20;
  let swipe: Swipe | undefined;

  function scrolled(start: Swipe) {
    return Math.abs(view.scrollY - start.scrollY) > 4;
  }

  function textSelected() {
    return document.getSelection()?.isCollapsed === false;
  }

  function allowsSwipe(target: EventTarget | null) {
    if (!(target instanceof view.Element)) return false;
    if (
      target.closest(
        "a, button, input, textarea, select, label, summary, [contenteditable], [role=button], pre, audio, video",
      )
    )
      return false;
    for (
      let element: Element | null = target;
      element && element !== node;
      element = element.parentElement
    ) {
      if (
        element.scrollWidth > element.clientWidth &&
        ["auto", "scroll"].includes(view.getComputedStyle(element).overflowX)
      )
        return false;
    }
    return true;
  }

  function start(event: TouchEvent) {
    swipe = undefined;
    const touch = event.touches[0];
    if (
      event.touches.length !== 1 ||
      touch.clientX < edge ||
      touch.clientX > document.documentElement.clientWidth - edge ||
      Math.abs((view.visualViewport?.scale ?? 1) - 1) > 0.01 ||
      textSelected() ||
      !allowsSwipe(event.target)
    )
      return;

    swipe = {
      identifier: touch.identifier,
      x: touch.clientX,
      y: touch.clientY,
      started: event.timeStamp,
      scrollY: view.scrollY,
    };
  }

  function move(event: TouchEvent) {
    if (!swipe) return;
    const touch = event.touches[0];
    if (event.touches.length !== 1 || touch.identifier !== swipe.identifier) {
      cancel();
      return;
    }
    const dx = touch.clientX - swipe.x;
    const horizontal = Math.abs(dx);
    const vertical = Math.abs(touch.clientY - swipe.y);
    if (!swipe.direction) {
      if (vertical >= 12 && horizontal < 1.3 * vertical) {
        swipe = undefined;
        return;
      }
      if (!event.cancelable || horizontal < 8 || horizontal < 1.3 * vertical) {
        return;
      }
      swipe.direction = dx < 0 ? "next" : "previous";
    }
    // Claim a horizontal gesture during the drag, before native scrolling can
    // take over. Wait for release to decide whether to change articles.
    if (event.cancelable) event.preventDefault();
  }

  function end(event: TouchEvent) {
    const start = swipe;
    swipe = undefined;
    // Residual scrolling from an earlier gesture can continue after a new
    // horizontal drag has been claimed.
    if (
      !start ||
      event.touches.length ||
      (!start.direction && event.timeStamp - start.started > 650) ||
      (!start.direction && scrolled(start)) ||
      textSelected()
    )
      return;
    const touch = Array.from(event.changedTouches).find(
      ({ identifier }) => identifier === start.identifier,
    );
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const direction = dx < 0 ? "next" : "previous";
    if (
      Math.abs(dx) < (start.direction ? 32 : 40) ||
      Math.abs(dx) < 1.3 * Math.abs(dy) ||
      (start.direction && start.direction !== direction)
    )
      return;
    if (navigate(direction)) event.preventDefault();
  }

  function cancel() {
    swipe = undefined;
  }

  node.addEventListener("touchstart", start, { passive: true });
  node.addEventListener("touchmove", move, { passive: false });
  node.addEventListener("touchend", end, { passive: false });
  node.addEventListener("touchcancel", cancel, { passive: true });
  return {
    update(callback: typeof navigate) {
      navigate = callback;
      cancel();
    },
    destroy() {
      node.removeEventListener("touchstart", start);
      node.removeEventListener("touchmove", move);
      node.removeEventListener("touchend", end);
      node.removeEventListener("touchcancel", cancel);
    },
  };
}
