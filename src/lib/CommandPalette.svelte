<script lang="ts">
import { fromAction } from "svelte/attachments";
import { afterNavigate } from "$app/navigation";
import { page } from "$app/state";
import { onMount, tick } from "svelte";
import { commandPaletteEvent, paletteCommands } from "./navigation-commands.ts";
import { dismissibleDialog } from "./popup-dismissal.ts";
import { adjacentIndex } from "./shortcuts.ts";

let { admin }: { admin: boolean } = $props();
let dialog: HTMLDialogElement;
let search: HTMLInputElement;
let query = $state("");
let selected = $state(0);
let matches = $derived(paletteCommands(query, admin));

function open() {
  if (document.querySelector("dialog[open]")) return;
  query = "";
  selected = 0;
  dialog.showModal();
  dialog.querySelector("ul")?.scrollTo(0, 0);
  search.focus();
}

onMount(() => {
  window.addEventListener(commandPaletteEvent, open);
  return () => window.removeEventListener(commandPaletteEvent, open);
});

afterNavigate(() => {
  if (dialog?.open) dialog.close();
});

function shortcut(event: KeyboardEvent) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.repeat ||
    event.key.toLowerCase() !== "k" ||
    event.altKey ||
    event.shiftKey ||
    event.metaKey === event.ctrlKey ||
    document.querySelector("dialog[open]")
  )
    return;
  event.preventDefault();
  open();
}

async function select(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing) return;
  if (event.key === "Enter" && matches[selected]) {
    event.preventDefault();
    dialog.querySelector<HTMLAnchorElement>(`#command-${selected}`)?.click();
  } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    selected = adjacentIndex(selected, matches.length, event.key === "ArrowDown" ? 1 : -1);
    await tick();
    dialog.querySelector(`#command-${selected}`)?.scrollIntoView({
      block: "nearest",
    });
  }
}
</script>

<svelte:window onkeydown={shortcut} />

<dialog
  class="app-dialog command-palette"
  aria-labelledby="command-palette-title"
  bind:this={dialog}
  {@attach fromAction(dismissibleDialog)}>
  <header class="dialog-heading">
    <h2 id="command-palette-title">Go to</h2>
    <button type="button" class="button quiet" onclick={() => dialog.close()}>Close</button>
  </header>
  <input
    type="search"
    placeholder="Go to a page or search your library"
    aria-label="Go to a page or search your library"
    bind:this={search}
    bind:value={query}
    oninput={() => (selected = 0)}
    onkeydown={select}
    role="combobox"
    aria-autocomplete="list"
    aria-expanded="true"
    aria-controls="command-destinations"
    aria-activedescendant={matches[selected] ? `command-${selected}` : undefined}
    autocomplete="off">
  <ul id="command-destinations" role="listbox" aria-label="Commands">
    {#each matches as command, index (command.href)}
      <li role="presentation">
        <a
          id={`command-${index}`}
          role="option"
          aria-selected={selected === index}
          href={command.href}
          tabindex="-1"
          data-sveltekit-reload={page.url.pathname.startsWith("/feeds/read/") ? "" : undefined}
          onclick={() => dialog.close()}
          >{command.label}</a
        >
      </li>
    {/each}
  </ul>
</dialog>

<style>
.command-palette input {
  box-sizing: border-box;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--control-border);
  border-radius: 8px;
  background: var(--surface);
  color: var(--ink);
}
.command-palette ul {
  margin: 10px 0 0;
  max-height: min(20rem, 48dvh);
  overflow: auto;
  padding: 0;
  list-style: none;
}
.command-palette li a {
  display: block;
  padding: 8px 12px;
  border-radius: 6px;
  color: var(--ink);
  text-decoration: none;
  overflow-wrap: anywhere;
}
.command-palette a[aria-selected="true"],
.command-palette li a:hover {
  background: var(--nav-active);
}
</style>
