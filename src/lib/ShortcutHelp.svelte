<script lang="ts">
import { onMount } from "svelte";
import Icon from "./Icon.svelte";
import { dismissibleBackdrop } from "./popup-dismissal.ts";
import { shortcutKey } from "./shortcuts.ts";

type Actions = Record<string, () => boolean | void>;
let { actions }: { actions: Actions } = $props();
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
      { keys: ["/"], label: "Search bookmarks" },
      { keys: ["N"], label: "Save a link" },
    ],
  },
  {
    name: "Reader",
    shortcuts: [
      { keys: ["N", "P"], label: "Next or previous article" },
      { keys: ["M"], label: "Mark read or unread" },
      { keys: ["R"], label: "Mark read and open next" },
      { keys: ["L"], label: "Switch article layout" },
      { keys: ["H"], label: "Toggle passages" },
      { keys: ["A"], label: "Toggle article options" },
      { keys: ["O"], label: "Open original" },
      { keys: ["Esc"], label: "Return to the list" },
    ],
  },
  {
    name: "Anywhere",
    shortcuts: [
      { keys: ["?"], label: "Show shortcuts" },
      { keys: ["Esc"], label: "Close a dialog" },
    ],
  },
];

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
    Boolean(target.closest("input, textarea, select, [role='textbox']"))
  );
  const key = shortcutKey(
    event,
    editing,
    Boolean(document.querySelector("dialog[open]")),
  );
  if (!key || (!singleKeys && key.length === 1)) return;

  if (key === "?") {
    event.preventDefault();
    dialog.showModal();
  } else if (Object.hasOwn(actions, key) && actions[key]() !== false) {
    event.preventDefault();
  }
}
</script>

<svelte:window onkeydown={handle} />

<button class="button icon-only" type="button" aria-label="Keyboard shortcuts"
  title="Keyboard shortcuts" onclick={() => dialog.showModal()}>
  <Icon name="keyboard" size={17} />
</button>

<dialog class="app-dialog" aria-labelledby="shortcuts-heading"
  bind:this={dialog} use:dismissibleBackdrop>
  <header class="dialog-heading">
    <h2 id="shortcuts-heading">Keyboard shortcuts</h2>
    <button class="button icon-only" type="button" aria-label="Close"
      onclick={() => dialog.close()}>
      <Icon name="close" size={17} />
    </button>
  </header>

  {#each groups as group (group.name)}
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
