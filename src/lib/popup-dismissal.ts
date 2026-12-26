import { on } from "svelte/events";

const popups = new WeakMap<Document, Set<HTMLDetailsElement>>();

function closeOnOutsidePointer(event: PointerEvent) {
  const document = event.currentTarget as Document;
  if (document.querySelector("dialog[open]")) return;
  const open = popups.get(document);
  const path = event.composedPath();
  for (const popup of open ?? []) {
    if (popup.open && !path.includes(popup)) popup.open = false;
  }
}

function closeOnEscape(event: KeyboardEvent) {
  if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) {
    return;
  }
  const document = event.currentTarget as Document;
  if (document.querySelector("dialog[open]")) return;
  const registered = popups.get(document);
  if (!registered) return;
  const open = [...registered].filter((popup) => popup.open);
  // The event path starts at the focused control, so an inner popup wins.
  const popup =
    event
      .composedPath()
      .map((target) => open.find((item) => item === target))
      .find((item) => item !== undefined) ?? open.at(-1);
  if (!popup) return;
  event.preventDefault();
  popup.open = false;
  popup.querySelector<HTMLElement>(":scope > summary")?.focus();
}

export function dismissiblePopup(popup: HTMLDetailsElement) {
  const document = popup.ownerDocument;
  let registered = popups.get(document);
  if (!registered) {
    registered = new Set();
    popups.set(document, registered);
    document.addEventListener("pointerdown", closeOnOutsidePointer, true);
    document.addEventListener("keydown", closeOnEscape);
  }
  registered.add(popup);
  return {
    destroy() {
      registered.delete(popup);
      if (registered.size) return;
      document.removeEventListener("pointerdown", closeOnOutsidePointer, true);
      document.removeEventListener("keydown", closeOnEscape);
      popups.delete(document);
    },
  };
}

export function dismissibleDialog(
  dialog: HTMLDialogElement,
  canDismiss = () => true,
) {
  let backdropPressed = false;
  function isBackdrop(event: MouseEvent) {
    if (event.target !== dialog) return false;
    const { top, bottom, left, right } = dialog.getBoundingClientRect();
    return (
      event.clientX < left ||
      event.clientX >= right ||
      event.clientY < top ||
      event.clientY >= bottom
    );
  }
  function pointerdown(event: PointerEvent) {
    backdropPressed = event.button === 0 && isBackdrop(event);
  }
  function click(event: MouseEvent) {
    if (dialog.open && backdropPressed && isBackdrop(event) && canDismiss()) {
      dialog.close();
    }
    backdropPressed = false;
  }
  // Search inputs can consume Escape before the browser dismisses the dialog.
  const removeKeydown = on(dialog, "keydown", (event) => {
    if (
      !dialog.open ||
      event.key !== "Escape" ||
      event.defaultPrevented ||
      event.isComposing
    )
      return;
    event.preventDefault();
    if (!event.repeat && canDismiss()) dialog.close();
  });
  const removeCancel = on(dialog, "cancel", (event) => {
    if (!canDismiss()) event.preventDefault();
  });
  dialog.addEventListener("pointerdown", pointerdown);
  dialog.addEventListener("click", click);
  return {
    destroy() {
      removeKeydown();
      removeCancel();
      dialog.removeEventListener("pointerdown", pointerdown);
      dialog.removeEventListener("click", click);
    },
  };
}
