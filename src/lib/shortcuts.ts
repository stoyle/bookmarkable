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
    event.defaultPrevented || event.isComposing || event.altKey ||
    event.ctrlKey || event.metaKey || editing || modal ||
    (event.shiftKey && event.key !== "?")
  ) return;

  if (
    event.repeat &&
    !["j", "k", "ArrowDown", "ArrowUp"].includes(event.key)
  ) return;

  return event.key;
}

export function adjacentIndex(current: number, count: number, step: 1 | -1) {
  if (count === 0) return -1;
  if (current < 0) return step === 1 ? 0 : count - 1;
  return Math.max(0, Math.min(count - 1, current + step));
}
