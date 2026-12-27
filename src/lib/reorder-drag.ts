// Only a handle starts a drag, leaving the rest of the list free to scroll.
export function reorderDrag(
  list: HTMLOListElement,
  move: (from: number, to: number) => void,
) {
  const view = list.ownerDocument.defaultView ?? window;
  let cancel: (() => void) | undefined;

  function start(event: PointerEvent) {
    if (
      cancel ||
      !event.isPrimary ||
      event.button !== 0 ||
      !(event.target instanceof view.Element)
    )
      return;
    const handle = event.target.closest("[data-grip]");
    const target = handle?.closest("li");
    if (!target) return;
    const row = target;
    event.preventDefault();
    const pointer = event.pointerId;
    list.setPointerCapture(pointer);
    const rows = Array.from(list.querySelectorAll("li"));
    const from = rows.indexOf(row);
    const height = row.getBoundingClientRect().height;
    const origin = event.clientY + list.scrollTop;
    let y = event.clientY;
    let to = from;
    let frame = 0;
    row.classList.add("dragging");

    function paint() {
      const offset = Math.max(
        -from * height,
        Math.min(
          (rows.length - 1 - from) * height,
          y + list.scrollTop - origin,
        ),
      );
      row.style.transform = `translateY(${offset}px)`;
      const next = from + Math.round(offset / height);
      if (next === to) return;
      for (let i = Math.min(to, next); i <= Math.max(to, next); i++) {
        if (i === from) continue;
        const shift =
          i < from && i >= next ? 1 : i > from && i <= next ? -1 : 0;
        rows[i].style.transform = shift
          ? `translateY(${height * shift}px)`
          : "";
      }
      to = next;
    }

    function autoScroll() {
      frame = 0;
      const bounds = list.getBoundingClientRect();
      const edge = Math.min(44, bounds.height / 4);
      const dy =
        Math.max(0, y - bounds.bottom + edge) -
        Math.max(0, bounds.top + edge - y);
      const previous = list.scrollTop;
      list.scrollTop += Math.max(-12, Math.min(12, dy / 3));
      if (previous !== list.scrollTop) {
        paint();
        frame = view.requestAnimationFrame(autoScroll);
      }
    }
    function track(e: PointerEvent) {
      if (e.pointerId !== pointer) return;
      y = e.clientY;
      paint();
      if (!frame) frame = view.requestAnimationFrame(autoScroll);
    }
    function stop(e?: PointerEvent) {
      if (e && e.pointerId !== pointer) return;
      if (e?.type === "pointerup") {
        y = e.clientY;
        paint();
      }
      view.cancelAnimationFrame(frame);
      list.removeEventListener("pointermove", track);
      list.removeEventListener("pointerup", stop);
      list.removeEventListener("pointercancel", stop);
      list.removeEventListener("lostpointercapture", stop);
      if (list.hasPointerCapture(pointer)) list.releasePointerCapture(pointer);
      row.classList.remove("dragging");
      for (let i = Math.min(from, to); i <= Math.max(from, to); i++)
        rows[i].style.transform = "";
      cancel = undefined;
      if (e?.type === "pointerup" && from !== to) move(from, to);
    }
    cancel = stop;
    list.addEventListener("pointermove", track);
    list.addEventListener("pointerup", stop);
    list.addEventListener("pointercancel", stop);
    list.addEventListener("lostpointercapture", stop);
  }
  list.addEventListener("pointerdown", start);
  return () => {
    cancel?.();
    list.removeEventListener("pointerdown", start);
  };
}
