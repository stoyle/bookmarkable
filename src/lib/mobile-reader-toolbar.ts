import { readingOffset } from "./reading-progress.ts";

export const readerToolbarRestored = "bookmarkable-reader-restored";

export function readerToolbarScroll(startOffset = 0) {
  let hidden = false;
  let edge = startOffset;
  let previousExtent: number | undefined;
  return (offset: number, extent: number, toolbarHeight: number) => {
    if (offset <= 8) {
      hidden = false;
      edge = offset;
    } else if (previousExtent !== undefined && extent !== previousExtent) {
      // Expanding the frame can clamp its offset near the bottom.
      edge = offset;
    } else if (hidden) {
      edge = Math.max(edge, offset);
      if (edge - offset >= 20) {
        hidden = false;
        edge = offset;
      }
    } else {
      edge = Math.min(edge, offset);
      if (
        extent > toolbarHeight + 24 &&
        offset >= Math.max(56, toolbarHeight) && offset - edge >= 24
      ) {
        hidden = true;
        edge = offset;
      }
    }
    previousExtent = extent;
    return hidden;
  };
}

export function mobileReaderToolbar(
  node: HTMLElement,
  frame?: HTMLIFrameElement,
) {
  const document = node.ownerDocument;
  const view = document.defaultView!;
  const mobile = view.matchMedia("(max-width: 700px)");
  let lastOffset = 0;
  let scroll = readerToolbarScroll();
  function reset() {
    scroll = readerToolbarScroll(lastOffset);
    node.classList.remove("reader-chrome-hidden");
  }

  function update(offset: number, extent: number) {
    lastOffset = offset;
    const hidden = scroll(offset, extent, node.offsetHeight);
    if (
      hidden && !node.classList.contains("reader-chrome-hidden") &&
      !node.matches(":focus-within")
    ) {
      for (
        const popup of node.querySelectorAll<HTMLDetailsElement>(
          "details[open]",
        )
      ) {
        popup.open = false;
      }
    }
    node.classList.toggle("reader-chrome-hidden", hidden);
  }

  function documentScroll() {
    if (!mobile.matches || frame) return;
    const extent = Math.max(
      0,
      document.documentElement.scrollHeight - view.innerHeight,
    );
    update(Math.min(extent, Math.max(0, view.scrollY)), extent);
  }

  function documentRestored() {
    lastOffset = Math.max(0, view.scrollY);
    reset();
  }

  function receive(event: MessageEvent) {
    if (
      !mobile.matches || !frame?.contentWindow ||
      event.source !== frame.contentWindow || event.origin !== "null" ||
      event.data?.type !== "bookmarkable-position" ||
      event.data.kind !== "scroll"
    ) return;
    const offset = readingOffset(event.data.offset);
    const extent = readingOffset(event.data.extent);
    if (offset === null || extent === null || offset > extent) return;
    if (event.data.kind === "restored") {
      lastOffset = offset;
      reset();
    } else update(offset, extent);
  }

  mobile.addEventListener("change", reset);
  node.addEventListener("focusin", reset);
  node.addEventListener(readerToolbarRestored, documentRestored);
  view.addEventListener("scroll", documentScroll, { passive: true });
  view.addEventListener("message", receive);
  return {
    update(next: HTMLIFrameElement | undefined) {
      frame = next;
      lastOffset = 0;
      reset();
    },
    destroy() {
      mobile.removeEventListener("change", reset);
      node.removeEventListener("focusin", reset);
      node.removeEventListener(readerToolbarRestored, documentRestored);
      view.removeEventListener("scroll", documentScroll);
      view.removeEventListener("message", receive);
    },
  };
}
