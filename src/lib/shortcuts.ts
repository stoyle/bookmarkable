export const feedLoadArticleKey = "f";
export const feedBookmarkKeys = { queue: "s", library: "b" } as const;
export const bookmarkStarKey = "s";
export const bookmarkTrashKey = "d";
export const privateCopyKey = "c";

export const readerNeighborKeys = ["ArrowLeft", "ArrowRight"] as const;
export const savedReaderFrameKeys = [
  ...readerNeighborKeys,
  "t",
  bookmarkStarKey,
  bookmarkTrashKey,
  privateCopyKey,
];

export function moveBookmarkToTrash(
  scope?: ParentNode | null,
  before?: () => void,
) {
  const button = scope?.querySelector<HTMLButtonElement>(
    'button[name="action"][value="trash"]',
  );
  if (!button || button.disabled) return false;
  before?.();
  button.click();
  return true;
}

type KeyEvent = Pick<
  KeyboardEvent,
  | "altKey"
  | "ctrlKey"
  | "defaultPrevented"
  | "isComposing"
  | "key"
  | "metaKey"
  | "repeat"
  | "shiftKey"
>;

export function shortcutKey(event: KeyEvent, editing: boolean, modal: boolean) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    editing ||
    modal ||
    (event.shiftKey && event.key !== "?")
  )
    return;

  if (event.repeat && !["j", "k", "ArrowDown", "ArrowUp"].includes(event.key))
    return;

  return event.key;
}

export function adjacentIndex(current: number, count: number, step: 1 | -1) {
  if (count === 0) return -1;
  if (current < 0) return step === 1 ? 0 : count - 1;
  return Math.max(0, Math.min(count - 1, current + step));
}

export function focusAdjacent(
  elements: NodeListOf<HTMLElement>,
  step: 1 | -1,
  active: Element | null,
) {
  const current = Array.prototype.indexOf.call(elements, active);
  const next = elements[adjacentIndex(current, elements.length, step)];
  if (!next) return false;
  next.focus();
  return true;
}

export function focusListItem(list: HTMLUListElement) {
  function selectRow(event: MouseEvent) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      list.ownerDocument.getSelection()?.isCollapsed === false
    )
      return;

    const { target } = event;
    const view = list.ownerDocument.defaultView;
    if (!view || !(target instanceof view.Element)) return;
    if (target.closest("a, button, input, label, summary, [contenteditable]")) {
      return;
    }
    const row = target.closest("li");
    if (row?.parentElement === list) {
      row.querySelector<HTMLAnchorElement>("a[data-item-id]")?.focus({
        preventScroll: true,
      });
    }
  }

  list.addEventListener("click", selectRow);
  return { destroy: () => list.removeEventListener("click", selectRow) };
}
