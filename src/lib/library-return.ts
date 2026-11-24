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
export const libraryReturnKey = "bookmarkable-library-return";

export interface ListReturn {
  path: string;
  opened: string;
  order: string[];
  offset: number;
  rowTop: number | null;
  keyboard: boolean;
}

export function readListReturn(
  storage: Storage,
  path: string,
): ListReturn | null {
  try {
    const saved = JSON.parse(storage.getItem(libraryReturnKey) ?? "null") as
      | ListReturn
      | null;
    return saved?.path === path && Number.isFinite(saved.offset) &&
        Array.isArray(saved.order)
      ? saved
      : null;
  } catch {
    return null;
  }
}

export function writeListReturn(storage: Storage, snapshot: ListReturn) {
  try {
    storage.setItem(libraryReturnKey, JSON.stringify(snapshot));
  } catch {
    // Returning still uses the browser's normal navigation without storage.
  }
}
