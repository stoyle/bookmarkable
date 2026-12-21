<script lang="ts">
import { tick } from "svelte";
import { bookmarkTagsTextLimit } from "./bookmark-input.ts";
import { completeTag, suggestTags } from "./tag-suggestions.ts";

let {
  id,
  tags,
  value = $bindable(""),
  onedit,
  placeholder,
  readonly = false,
  required = false,
  inline = false,
}: {
  id: string;
  tags: readonly string[];
  value?: string;
  onedit?: (value: string) => void;
  placeholder?: string;
  readonly?: boolean;
  required?: boolean;
  inline?: boolean;
} = $props();

let input: HTMLInputElement;
let cursor = $state(0);
let focused = $state(false);
let dismissed = $state(false);
let active = $state(-1);
let touchPointer = $state<number | null>(null);
let options = $derived(suggestTags(tags, value, cursor));
let open = $derived(
  (focused || touchPointer !== null) &&
    !dismissed && !readonly && options.length > 0,
);
let listId = $derived(`${id}-suggestions`);

function trackCaret() {
  const next = input.selectionStart ?? input.value.length;
  if (cursor !== next) active = -1;
  cursor = next;
}

function edit(next: string) {
  value = next;
  onedit?.(next);
}

async function choose(tag: string) {
  if (dismissed || readonly) return;
  const completed = completeTag(value, cursor, tag);
  if (completed.value.length > input.maxLength) return;
  edit(completed.value);
  dismissed = true;
  active = -1;
  cursor = completed.cursor;
  await tick();
  input?.setSelectionRange(completed.cursor, completed.cursor);
}

function pointerDown(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0) return;
  // A touch can blur the input before a click reaches the suggestion.
  if (event.pointerType === "touch") touchPointer = event.pointerId;
  event.preventDefault();
}

function pointerCanceled(event: PointerEvent) {
  if (touchPointer === event.pointerId) touchPointer = null;
}

function pointerUp(event: PointerEvent, tag: string) {
  if (touchPointer !== event.pointerId) return;
  touchPointer = null;
  const option = event.currentTarget;
  if (
    option instanceof HTMLElement &&
    option.contains(
      option.ownerDocument.elementFromPoint(event.clientX, event.clientY),
    )
  ) void choose(tag);
}

function handleKey(event: KeyboardEvent) {
  if (readonly || event.isComposing) return;
  if (event.key === "Escape" && open) {
    event.preventDefault();
    event.stopPropagation();
    dismissed = true;
  } else if (
    (event.key === "ArrowDown" || event.key === "ArrowUp") && options.length
  ) {
    event.preventDefault();
    dismissed = false;
    const step = event.key === "ArrowDown" ? 1 : -1;
    active = active < 0
      ? (step > 0 ? 0 : options.length - 1)
      : (active + step + options.length) % options.length;
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({
      block: "nearest",
    });
  } else if (event.key === "Enter" && open && options[active]) {
    event.preventDefault();
    void choose(options[active]);
  }
}
</script>

<div class={["tag-entry", { inline }]}>
  <input {id} name="tags" type="text" maxlength={bookmarkTagsTextLimit} bind:this={input} {value} {placeholder}
    {readonly} {required} autocomplete="off" role="combobox" aria-autocomplete="list"
    aria-expanded={open} aria-controls={open ? listId : undefined}
    aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
    oninput={() => {
      edit(input.value);
      trackCaret();
      active = -1;
      dismissed = false;
    }}
    onfocus={() => {
      focused = true;
      dismissed = false;
      trackCaret();
    }}
    onblur={() => { focused = false; active = -1; }}
    onselect={trackCaret}
    onclick={trackCaret}
    onkeyup={trackCaret}
    onkeydown={handleKey}>
  {#if open}
    <ul id={listId} role="listbox" aria-label="Existing tags">
      {#each options as tag, index (tag)}
        <li id={`${listId}-${index}`} role="option" tabindex="-1" aria-selected={active === index}
          onpointerdown={pointerDown} onpointerup={(event) => pointerUp(event, tag)}
          onpointercancel={pointerCanceled} onlostpointercapture={pointerCanceled}
          onclick={() => choose(tag)}
          onkeydown={(event) => { if (event.key === "Enter") void choose(tag); }}>{tag}</li>
      {/each}
    </ul>
  {/if}
</div>

<style>
.tag-entry {
  position: relative;
  min-width: 0;
  width: 100%;
}
input {
  width: 100%;
  padding: 7px 8px;
  border: 1px solid var(--control-border);
  border-radius: 6px;
  background: var(--surface);
  color: var(--ink);
}
ul {
  position: absolute;
  z-index: 3;
  inset-inline: 0;
  inset-block-start: calc(100% + 4px);
  max-height: 10rem;
  overflow: auto;
  margin: 0;
  padding: 4px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: var(--surface);
  box-shadow: 0 5px 16px var(--shadow);
  list-style: none;
  font-size: 14px;
}
.inline ul {
  position: static;
  margin-block-start: 4px;
  box-shadow: none;
}
li {
  padding: 6px 8px;
  border-radius: 5px;
  overflow-wrap: anywhere;
  cursor: pointer;
}
li:hover,
li[aria-selected="true"] {
  background: var(--nav-active);
  color: var(--green);
}
</style>
