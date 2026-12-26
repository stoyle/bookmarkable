import { moveBookmarkToTrash } from "./shortcuts.ts";

const width = 88;
const threshold = 36;

export function listSwipe(list: HTMLUListElement, enabled: boolean) {
  const document = list.ownerDocument;
  const view = document.defaultView ?? window;
  const mobile = view.matchMedia("(max-width: 700px)");
  let open: HTMLElement | undefined;
  let drag:
    | {
        row: HTMLElement;
        pointer: number;
        x: number;
        y: number;
        offset: number;
        left: boolean;
        right: boolean;
        moving: boolean;
      }
    | undefined;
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
      event.button !== 0 ||
      event.clientX < 32 ||
      event.clientX > document.documentElement.clientWidth - 32 ||
      (view.visualViewport?.scale ?? 1) !== 1 ||
      document.getSelection()?.isCollapsed === false ||
      target.closest("button, input, summary, details, .row-action")
    )
      return;
    const row = target.closest<HTMLElement>(".swipe-item");
    if (
      !row ||
      row.parentElement !== list ||
      row.querySelector("details[open]")
    ) {
      return;
    }
    drag = {
      row,
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      offset:
        row === open ? (row.dataset.reveal === "trash" ? width : -width) : 0,
      left: !!row.querySelector('[data-swipe-action="state"]'),
      right: !!row.querySelector('[data-swipe-action="trash"]'),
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
    const distance = drag.offset + dx;
    const allowed = distance < 0 ? drag.left : drag.right;
    // Ease into the stop instead of hitting a hard limit under the finger.
    const pull = Math.abs(distance);
    const travel = pull <= 64 ? pull : width - 24 * Math.exp(-(pull - 64) / 24);
    const offset = allowed ? Math.sign(distance) * travel : 0;
    drag.row.style.setProperty("--drag", `${offset}px`);
  }

  function end(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointer) return;
    const { row, moving, x, offset, left, right } = drag;
    drag = undefined;
    if (!moving) return;
    suppressClick = true;
    row.style.removeProperty("--drag");
    delete row.dataset.dragging;
    const distance = offset + event.clientX - x;
    close();
    if (distance < 0 ? !left : !right) return;
    if (row.hasAttribute("data-swipe-immediate")) {
      if (distance <= -56) changeState(row);
      return;
    }
    if (Math.abs(distance) >= threshold) {
      row.dataset.reveal = distance > 0 ? "trash" : "state";
      open = row;
    }
  }

  function changeState(row: HTMLElement) {
    row.querySelector<HTMLButtonElement>("[data-swipe-state]")?.click();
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
    else changeState(row);
  }

  function handleEscape(event: KeyboardEvent) {
    if (event.key !== "Escape" || !open) return;
    event.preventDefault();
    open.querySelector<HTMLElement>("[data-item-id]")?.focus({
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
  document.addEventListener("keydown", handleEscape);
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
      document.removeEventListener("keydown", handleEscape);
      mobile.removeEventListener("change", configure);
    },
  };
}
