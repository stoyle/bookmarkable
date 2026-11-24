<script lang="ts">
import { onMount } from "svelte";
import Icon from "./Icon.svelte";
import { dismissibleDialog } from "./popup-dismissal.ts";
import {
  commandPaletteEvent,
  openCommandPalette,
} from "./navigation-commands.ts";
import { assetModes } from "./reader-assets.ts";
import {
  readerFrameSwipeEvent,
  type ReaderSwipeDirection,
} from "./reader-swipe.ts";
import {
  bookmarkStarKey,
  bookmarkTrashKey,
  feedBookmarkKeys,
  feedLoadArticleKey,
  savedReaderFrameKeys,
  shortcutKey,
} from "./shortcuts.ts";

const modeShortcuts = assetModes.map(({ shortcut, label }) => ({
  keys: [shortcut],
  label: `Switch to ${label}`,
}));

type Actions = Record<string, () => boolean | void>;
let {
  actions,
  feedReader = false,
  feedList = false,
  mobilePalette = false,
  frame,
  onSwipe,
}: {
  actions: Actions;
  feedReader?: boolean;
  feedList?: boolean;
  mobilePalette?: boolean;
  frame?: HTMLIFrameElement;
  onSwipe?: (direction: ReaderSwipeDirection) => boolean;
} = $props();
let dialog: HTMLDialogElement;
let singleKeys = $state(true);
const storageKey = "bookmarkable-single-key-shortcuts";

const groups = [
  {
    name: "Library",
    shortcuts: [
      {
        keys: ["↓", "↑"],
        alternative: ["J", "K"],
        label: "Next or previous bookmark",
      },
      { keys: ["Enter"], label: "Open focused bookmark" },
      { keys: ["T"], label: "Edit tags on the focused bookmark" },
      {
        keys: [bookmarkStarKey.toUpperCase()],
        label: "Star or unstar the focused bookmark",
      },
      {
        keys: [bookmarkTrashKey.toUpperCase()],
        label: "Move the focused bookmark to Trash",
      },
      { keys: ["/"], label: "Search bookmarks" },
      { keys: ["N"], label: "Save a link" },
    ],
  },
  {
    name: "Reader",
    shortcuts: [
      {
        keys: ["→", "←"],
        alternative: ["N", "P"],
        label: "Next or previous article",
      },
      { keys: ["T"], label: "Edit article tags" },
      {
        keys: [bookmarkStarKey.toUpperCase()],
        label: "Star or unstar the article",
      },
      {
        keys: [bookmarkTrashKey.toUpperCase()],
        label: "Move the article to Trash",
      },
      { keys: ["M"], label: "Mark read or unread" },
      { keys: ["R"], label: "Mark read and open next" },
      { keys: ["H"], label: "Toggle passages" },
      { keys: ["A"], label: "Toggle article options" },
      { keys: ["O"], label: "Open original" },
      ...modeShortcuts,
      { keys: ["Esc"], label: "Return to the list" },
    ],
  },
  {
    name: "Anywhere",
    shortcuts: [
      {
        keys: ["⌘", "K"],
        alternative: ["Ctrl", "K"],
        label: "Open command palette",
      },
      { keys: ["?"], label: "Show shortcuts" },
      { keys: ["Esc"], label: "Close a dialog" },
    ],
  },
];

const feedGroups = [
  {
    name: "Feed Reader",
    shortcuts: [
      { keys: ["→"], alternative: ["N"], label: "Next feed item" },
      { keys: ["←"], alternative: ["P"], label: "Previous item" },
      {
        keys: [feedBookmarkKeys.queue.toUpperCase()],
        label: "Save to Read later",
      },
      {
        keys: [feedBookmarkKeys.library.toUpperCase()],
        label: "Add to Library",
      },
      { keys: ["M"], label: "Mark read or unread" },
      { keys: [feedLoadArticleKey.toUpperCase()], label: "Load full article" },
      { keys: ["O"], label: "Open original" },
      ...modeShortcuts,
      { keys: ["Esc"], label: "Back to Feeds" },
    ],
  },
  groups[2],
];

const feedListGroups = [{
  name: "Feeds",
  shortcuts: [
    {
      keys: ["↓", "↑"],
      alternative: ["J", "K"],
      label: "Next or previous feed item",
    },
    { keys: ["Enter"], label: "Open focused feed item" },
  ],
}, groups[2]];

onMount(() => {
  try {
    singleKeys = localStorage.getItem(storageKey) !== "off";
  } catch {
    // The setting also works for the current page when storage is unavailable.
  }
});

function handle(event: KeyboardEvent) {
  const target = event.target;
  const editing = target instanceof HTMLElement && (
    target.isContentEditable ||
    Boolean(
      target.closest(
        "input, textarea, select, [role='textbox'], [role='dialog']",
      ),
    )
  );
  const key = shortcutKey(
    event,
    editing,
    Boolean(document.querySelector("dialog[open]")),
  );
  if (
    (key === "ArrowLeft" || key === "ArrowRight") &&
    window.getSelection()?.isCollapsed === false
  ) return;
  if (key && runShortcut(key)) event.preventDefault();
}

function runShortcut(key: string) {
  if (!singleKeys && key.length === 1) return false;
  if (key === "?") {
    dialog.showModal();
    return true;
  }
  return Object.hasOwn(actions, key) && actions[key]() !== false;
}

function handleFrame(event: MessageEvent) {
  if (
    !frame || event.source !== frame.contentWindow || event.origin !== "null" ||
    document.querySelector("dialog[open]")
  ) return;
  if (event.data?.type === commandPaletteEvent) {
    openCommandPalette();
    return;
  }
  if (event.data?.type === readerFrameSwipeEvent) {
    const direction = event.data.direction;
    if (direction === "previous" || direction === "next") onSwipe?.(direction);
    return;
  }
  if (
    event.data?.type !== "bookmarkable-reader-shortcut" ||
    typeof event.data.key !== "string"
  ) return;
  if (
    !feedReader &&
    !savedReaderFrameKeys.includes(event.data.key) &&
    !assetModes.some(({ shortcut }) => shortcut === event.data.key)
  ) return;
  runShortcut(event.data.key);
}
</script>

<svelte:window onkeydown={handle} onmessage={handleFrame} />

<button class="button icon-only shortcuts-trigger" type="button"
  aria-label="Keyboard shortcuts"
  title="Keyboard shortcuts" onclick={() => dialog.showModal()}>
  <Icon name="keyboard" size={17} />
</button>
{#if mobilePalette}
  <button class="button icon-only palette-trigger" type="button"
  aria-label="Open command palette"
  title="Go to" onclick={openCommandPalette}>
  <Icon name="search" size={17} />
</button>
{/if}

<dialog class="app-dialog" aria-labelledby="shortcuts-heading"
  bind:this={dialog} use:dismissibleDialog>
  <header class="dialog-heading">
    <h2 id="shortcuts-heading">Keyboard shortcuts</h2>
    <button class="button icon-only" type="button" aria-label="Close"
      onclick={() => dialog.close()}>
      <Icon name="close" size={17} />
    </button>
  </header>

  {#each (feedReader ? feedGroups : feedList ? feedListGroups : groups) as group (group.name)}
    <section class="shortcut-group">
      <h3>{group.name}</h3>
      <dl>
        {#each group.shortcuts as shortcut (shortcut.label)}
          <div>
            <dt>{shortcut.label}</dt>
            <dd>
              {#each shortcut.keys as key (key)}<kbd>{key}</kbd>{/each}
              {#if shortcut.alternative}
                <span>or</span>
                {#each shortcut.alternative as key (key)}<kbd>{key}</kbd>{/each}
              {/if}
            </dd>
          </div>
        {/each}
      </dl>
    </section>
  {/each}
  <label class="shortcut-setting">
    <input type="checkbox" checked={singleKeys}
      onchange={(event) => {
        singleKeys = event.currentTarget.checked;
        try {
          localStorage.setItem(storageKey, singleKeys ? "on" : "off");
        } catch {
          // The setting still applies to the current page.
        }
      }}>
    Enable single-key shortcuts
  </label>
</dialog>

<style>
.palette-trigger {
  display: none;
}
@media (max-width: 700px), (hover: none) and (pointer: coarse) {
  .shortcuts-trigger {
    display: none;
  }
}
@media (max-width: 700px) {
  .palette-trigger {
    display: inline-flex;
    min-width: 44px;
    min-height: 44px;
  }
}
</style>
