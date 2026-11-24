export type ReaderSwipeDirection = "previous" | "next";
export const readerFrameSwipeEvent = "bookmarkable-reader-swipe";

type Swipe = {
  identifier: number;
  x: number;
  y: number;
  started: number;
  scrollY: number;
};

// The Original reader's nonced bridge also runs this function in its frame.
// Keep it self-contained so its serialized source needs no module imports.
export function readerSwipe(
  node: HTMLElement,
  navigate: (direction: ReaderSwipeDirection) => boolean,
) {
  const document = node.ownerDocument;
  const view = document.defaultView!;
  const edge = 32;
  let swipe: Swipe | undefined;

  function textSelected() {
    return document.getSelection()?.isCollapsed === false;
  }

  function allowsSwipe(target: EventTarget | null) {
    if (!(target instanceof view.Element)) return false;
    if (
      target.closest(
        "a, button, input, textarea, select, label, summary, [contenteditable], [role=button], pre, audio, video",
      )
    ) return false;
    for (
      let element: Element | null = target;
      element && element !== node;
      element = element.parentElement
    ) {
      if (
        element.scrollWidth > element.clientWidth &&
        ["auto", "scroll"].includes(view.getComputedStyle(element).overflowX)
      ) return false;
    }
    return true;
  }

  function start(event: TouchEvent) {
    swipe = undefined;
    const touch = event.touches[0];
    if (
      event.touches.length !== 1 || touch.clientX < edge ||
      touch.clientX > document.documentElement.clientWidth - edge ||
      Math.abs((view.visualViewport?.scale ?? 1) - 1) > 0.01 ||
      textSelected() ||
      !allowsSwipe(event.target)
    ) return;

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
      swipe = undefined;
      return;
    }
    const horizontal = Math.abs(touch.clientX - swipe.x);
    const vertical = Math.abs(touch.clientY - swipe.y);
    if (vertical >= 16 && vertical > horizontal / 1.7) swipe = undefined;
  }

  function end(event: TouchEvent) {
    const start = swipe;
    swipe = undefined;
    if (
      !start || event.touches.length || event.timeStamp - start.started > 450 ||
      view.scrollY !== start.scrollY || textSelected()
    ) return;
    const touch = Array.from(event.changedTouches).find(({ identifier }) =>
      identifier === start.identifier
    );
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (
      Math.abs(dx) < 72 || Math.abs(dy) > 36 ||
      Math.abs(dx) < 1.7 * Math.abs(dy)
    ) return;
    if (navigate(dx < 0 ? "next" : "previous")) event.preventDefault();
  }

  function cancel() {
    swipe = undefined;
  }

  node.addEventListener("touchstart", start, { passive: true });
  node.addEventListener("touchmove", move, { passive: true });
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
