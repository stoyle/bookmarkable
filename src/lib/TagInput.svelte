<script lang="ts">
import { onMount } from "svelte";
import { bookmarkTagsTextLimit } from "./bookmark-input.ts";
import { suggestTags } from "./tag-suggestions.ts";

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
// Until hydration, keep a normal comma-separated field for native submission.
let enhanced = $state(false);
onMount(() => {
  enhanced = true;
});
let editing = $state<{ text: string; draft: string; chips: string[] }>();
let draft = $derived(!enhanced ? value : editing?.text === value ? editing.draft : "");
let selected = $derived(
  enhanced
    ? editing?.text === value
      ? editing.chips
      : value
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
    : [],
);
let remaining = $derived(
  Math.max(0, bookmarkTagsTextLimit - selected.join(", ").length - (selected.length ? 2 : 0)),
);
let focused = $state(false);
let dismissed = $state(false);
let active = $state(-1);
let touchPointer = $state<number | null>(null);
let options = $derived(suggestTags(tags, draft, selected).filter((tag) => tag.length <= remaining));
let open = $derived(
  (focused || touchPointer !== null) && !dismissed && !readonly && options.length > 0,
);
let listId = $derived(`${id}-suggestions`);

function edit(chips: string[], pending: string) {
  const unique = [...new Set(chips.map((tag) => tag.trim().toLowerCase()).filter(Boolean))];
  const text = (pending ? [...unique, pending] : unique).join(", ");
  editing = { text, draft: pending, chips: unique };
  value = text;
  onedit?.(text);
  active = -1;
  dismissed = false;
}

function choose(tag: string) {
  if (dismissed || readonly) return;
  edit([...selected, tag], "");
  input.focus();
  dismissed = true;
}

function remove(index: number) {
  edit(
    selected.filter((_, i) => i !== index),
    draft,
  );
  input.focus();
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
    option.contains(option.ownerDocument.elementFromPoint(event.clientX, event.clientY))
  )
    choose(tag);
}

function handleKey(event: KeyboardEvent) {
  if (readonly || event.isComposing) return;
  if (event.key === "Escape" && open) {
    event.preventDefault();
    event.stopPropagation();
    dismissed = true;
  } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && options.length) {
    event.preventDefault();
    dismissed = false;
    const step = event.key === "ArrowDown" ? 1 : -1;
    active =
      active < 0
        ? step > 0
          ? 0
          : options.length - 1
        : (active + step + options.length) % options.length;
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({
      block: "nearest",
    });
  } else if (event.key === "Enter" && open && options[active]) {
    event.preventDefault();
    choose(options[active]);
  } else if (event.key === "Enter" && draft.trim()) {
    event.preventDefault();
    edit([...selected, draft], "");
  } else if (event.key === "Backspace" && !draft && selected.length) {
    event.preventDefault();
    remove(selected.length - 1);
  }
}
</script>

<div class={["tag-entry", { inline }]}>
  {#if enhanced}
    <input type="hidden" name="tags" {value}>
    {#if selected.length}
      <div class="chips" role="group" aria-label="Selected tags">
        {#each selected as tag, index}
          <button
            type="button"
            disabled={readonly}
            aria-label={`Remove tag ${tag}`}
            onclick={() => remove(index)}>
            {tag} <span aria-hidden="true">×</span>
          </button>
        {/each}
      </div>
    {/if}
  {/if}
  <input
    {id}
    name={enhanced ? undefined : "tags"}
    type="text"
    maxlength={remaining}
    bind:this={input}
    value={draft}
    {placeholder}
    {readonly}
    required={required && !selected.length}
    autocomplete="off"
    role="combobox"
    aria-autocomplete="list"
    aria-expanded={open}
    aria-controls={open ? listId : undefined}
    aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
    oninput={() => {
      const parts = input.value.split(",");
      const pending = parts.pop() ?? "";
      edit([...selected, ...parts], parts.length ? pending.trimStart() : pending);
      input.value = draft;
    }}
    onfocus={() => {
      focused = true;
      dismissed = false;
    }}
    onblur={() => {
      focused = false;
      active = -1;
    }}
    onkeydown={handleKey}>
  {#if open}
    <ul id={listId} role="listbox" aria-label="Existing tags">
      {#each options as tag, index (tag)}
        <li
          id={`${listId}-${index}`}
          role="option"
          tabindex="-1"
          aria-selected={active === index}
          onpointerdown={pointerDown}
          onpointerup={(event) => pointerUp(event, tag)}
          onpointercancel={pointerCanceled}
          onlostpointercapture={pointerCanceled}
          onclick={() => choose(tag)}
          onkeydown={(event) => {
            if (event.key === "Enter") choose(tag);
          }}>
          {tag}
        </li>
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
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-bottom: 6px;
}
.chips button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  overflow-wrap: anywhere;
  background: var(--nav-active);
  color: var(--green);
  border: 0;
  border-radius: 999px;
  padding: 5px 10px;
  font-size: 14px;
  min-height: 34px;
  cursor: pointer;
}
.chips span {
  font-size: 18px;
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
