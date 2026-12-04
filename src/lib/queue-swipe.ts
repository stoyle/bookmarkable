import { moveBookmarkToTrash } from "./shortcuts.ts";

const width = 88;
const threshold = 36;

export function queueSwipe(list: HTMLUListElement, enabled: boolean) {
  const document = list.ownerDocument;
  const view = document.defaultView!;
  const mobile = view.matchMedia("(max-width: 700px)");
  let open: HTMLElement | undefined;
  let drag: {
    row: HTMLElement;
    pointer: number;
    x: number;
    y: number;
    offset: number;
    moving: boolean;
  } | undefined;
  let suppressClick = false;

  function close() {
    if (open) {
      delete open.dataset.reveal;
      open = undefined;
    }
    if (drag) {
      drag.row.style.removeProperty("--drag");
      delete drag.row.dataset.dragging;
      drag = undefined;
    }
  }

  function start(event: PointerEvent) {
    suppressClick = false;
    const target = event.target;
    if (!(target instanceof view.Element)) return;
    if (!event.isPrimary || !enabled || !mobile.matches) {
      close();
      return;
    }
    if (drag || (open && !open.contains(target))) close();
    if (
      event.button !== 0 || event.clientX < 32 ||
      event.clientX > document.documentElement.clientWidth - 32 ||
      (view.visualViewport?.scale ?? 1) !== 1 ||
      document.getSelection()?.isCollapsed === false ||
      target.closest("button, input, summary, details, .row-action")
    ) return;
    const row = target.closest<HTMLElement>(".queue-item");
    if (
      !row || row.parentElement !== list || row.querySelector("details[open]")
    ) {
      return;
    }
    drag = {
      row,
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      offset: row === open
        ? (row.dataset.reveal === "read" ? width : -width)
        : 0,
      moving: false,
    };
  }

  function preventLinkDrag(event: DragEvent) {
    if (drag) event.preventDefault();
  }

  function move(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointer) return;
    const dx = event.clientX - drag.x;
    if (!drag.moving) {
      const dy = Math.abs(event.clientY - drag.y);
      if (Math.max(Math.abs(dx), dy) < 9) return;
      if (Math.abs(dx) < 1.5 * dy) {
        close();
        return;
      }
      drag.moving = true;
      drag.row.setPointerCapture(event.pointerId);
      drag.row.dataset.dragging = "";
    }
    const offset = Math.max(-width, Math.min(width, drag.offset + dx));
    drag.row.style.setProperty("--drag", `${offset}px`);
  }

  function end(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointer) return;
    const { row, moving, x, offset } = drag;
    drag = undefined;
    if (!moving) return;
    suppressClick = true;
    row.style.removeProperty("--drag");
    delete row.dataset.dragging;
    const distance = offset + event.clientX - x;
    close();
    if (Math.abs(distance) >= threshold) {
      row.dataset.reveal = distance > 0 ? "read" : "trash";
      open = row;
    }
  }

  function click(event: MouseEvent) {
    if (suppressClick && event.detail) {
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (!open || !(event.target instanceof view.Element)) return;
    const row = open;
    const action = event.target.closest<HTMLElement>("[data-swipe-action]");
    const revealed = row.dataset.reveal;
    close();
    if (!row.contains(event.target)) return;
    if (!action) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (action.dataset.swipeAction !== revealed) return;
    if (revealed === "trash") moveBookmarkToTrash(row);
    else row.querySelector<HTMLButtonElement>("[data-mark-read]")?.click();
  }

  function escape(event: KeyboardEvent) {
    if (event.key !== "Escape" || !open) return;
    event.preventDefault();
    open.querySelector<HTMLElement>(".bookmark-title")?.focus({
      preventScroll: true,
    });
    close();
  }

  function configure() {
    close();
    // SvelteKit otherwise starts loading the reader on touchstart, before swipe intent is known.
    if (enabled && mobile.matches) list.dataset.sveltekitPreloadData = "false";
    else delete list.dataset.sveltekitPreloadData;
  }

  configure();
  document.addEventListener("pointerdown", start, true);
  list.addEventListener("dragstart", preventLinkDrag);
  list.addEventListener("pointermove", move);
  list.addEventListener("pointerup", end);
  list.addEventListener("pointercancel", close);
  list.addEventListener("click", click, true);
  document.addEventListener("keydown", escape);
  mobile.addEventListener("change", configure);
  return {
    update(value: boolean) {
      enabled = value;
      configure();
    },
    destroy() {
      close();
      delete list.dataset.sveltekitPreloadData;
      document.removeEventListener("pointerdown", start, true);
      list.removeEventListener("dragstart", preventLinkDrag);
      list.removeEventListener("pointermove", move);
      list.removeEventListener("pointerup", end);
      list.removeEventListener("pointercancel", close);
      list.removeEventListener("click", click, true);
      document.removeEventListener("keydown", escape);
      mobile.removeEventListener("change", configure);
    },
  };
}
