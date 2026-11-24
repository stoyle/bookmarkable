export function returnBookmark(
  opened: string,
  previous: readonly string[],
  current: readonly string[],
) {
  if (current.includes(opened)) return opened;
  const index = previous.indexOf(opened);
  return (index >= 0
    ? previous.slice(index + 1).find((id) => current.includes(id))
    : undefined) ??
    current[Math.min(Math.max(0, index), current.length - 1)];
}

export function restoreListRow(
  saved: {
    opened: string;
    order: string[];
    offset: number;
    rowTop?: number | null;
  },
  links: readonly HTMLAnchorElement[],
  view: Pick<Window, "scrollBy" | "scrollTo"> = window,
) {
  const id = returnBookmark(
    saved.opened,
    saved.order,
    links.map((link) => link.dataset.itemId ?? ""),
  );
  const link = links.find((item) => item.dataset.itemId === id);
  if (
    link && typeof saved.rowTop === "number" && Number.isFinite(saved.rowTop)
  ) {
    view.scrollBy({
      top: link.getBoundingClientRect().top - saved.rowTop,
      behavior: "instant",
    });
  } else {
    view.scrollTo({ top: saved.offset, behavior: "instant" });
  }
  return link;
}

export function listRowTop(link: HTMLAnchorElement | undefined) {
  const bounds = link?.getBoundingClientRect();
  const height = link?.ownerDocument.defaultView?.innerHeight ?? 0;
  return bounds && bounds.bottom > 0 && bounds.top < height ? bounds.top : null;
}
