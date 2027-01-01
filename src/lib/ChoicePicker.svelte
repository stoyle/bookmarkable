<script lang="ts" generics="Value extends string">
import type { Snippet } from "svelte";
import { hideBrokenImage } from "#lib/image-error.ts";
import { fromAction } from "svelte/attachments";
import Icon from "./Icon.svelte";
import { type Choice, searchChoices } from "./choice-picker.ts";
import { focusAdjacent } from "./shortcuts.ts";
import { dismissiblePopup } from "./popup-dismissal.ts";

let {
  name,
  label,
  options,
  value = $bindable(),
  onchange,
  hrefFor,
  linkAction,
  searchPlaceholder,
  pageSize,
  emptySelectionLabel,
  count,
  inline = false,
  disabled = false,
}: {
  name: string;
  label: string;
  options: readonly Choice<Value>[];
  value: Value;
  onchange?: (value: Value) => void;
  hrefFor?: (value: Value) => string;
  linkAction?: Snippet<[Choice<Value>, () => void]>;
  searchPlaceholder?: string;
  pageSize?: number;
  emptySelectionLabel?: string;
  count?: number;
  inline?: boolean;
  disabled?: boolean;
} = $props();

let picker: HTMLDetailsElement;
let trigger: HTMLElement;
let optionList: HTMLDivElement;
let searchField: HTMLInputElement | undefined = $state();
let focusOnOpen = false;
let query = $state("");
let page = $state(0);
let { selected, matches, hiddenSelection, currentPage, pageCount, offset, total } = $derived(
  searchChoices(options, value, query, page, pageSize),
);
let current: Choice<Value> | undefined = $derived(
  emptySelectionLabel && selected?.value !== value
    ? { value, label: emptySelectionLabel }
    : selected,
);

const triggerLabel = $derived.by(() => {
  const text = current ? `${label}: ${current.label}` : label;
  return count === undefined ? text : `${text}, ${count} ${count === 1 ? "item" : "items"}`;
});

$effect(() => {
  const element = picker;
  element.addEventListener("keydown", handleKey);
  return () => element.removeEventListener("keydown", handleKey);
});

// Keep the disclosure's native state so a tap before hydration stays open.
function close() {
  picker.open = false;
  trigger.focus();
}

function choose(next: Value) {
  value = next;
  onchange?.(next);
}

function search(next: string) {
  query = next;
  page = 0;
}

function showPage(next: number) {
  page = next;
  optionList.scrollTop = 0;
}

function handleKey(event: KeyboardEvent) {
  if (event.key === "Tab" && picker.open && !hrefFor) {
    requestAnimationFrame(() => {
      if (picker && !picker.contains(picker.ownerDocument.activeElement)) {
        picker.open = false;
      }
    });
    return;
  }
  if (
    !picker.open ||
    disabled ||
    event.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey
  )
    return;
  // A touch or arrow key can leave focus on the trigger or an option.
  if (searchField && event.target !== searchField && event.key.length === 1 && event.key !== " ") {
    event.preventDefault();
    searchField.focus();
    search(query + event.key);
    return;
  }
  if (event.shiftKey) return;
  const input = event.target instanceof HTMLInputElement ? event.target : null;
  const vertical = event.key === "ArrowDown" || event.key === "ArrowUp";
  const horizontal = event.key === "ArrowLeft" || event.key === "ArrowRight";
  if (vertical || (horizontal && input?.type === "radio")) {
    const step = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1;
    if (
      focusAdjacent(
        picker.querySelectorAll(".choice-option :is(input, a)"),
        step,
        event.target instanceof Element ? event.target : null,
      )
    ) {
      event.preventDefault();
    }
  } else if ((event.key === "Enter" || (event.key === " " && input?.type === "radio")) && input) {
    event.preventDefault();
    const option =
      input === searchField ? matches[0] : matches.find(({ value }) => value === input.value);
    if (!option) return;
    if (hrefFor) {
      picker.querySelector<HTMLAnchorElement>(".choice-option a")?.click();
      return;
    }
    choose(option.value);
    close();
  }
}
</script>

<details
  class={["choice-picker", { inline }]}
  bind:this={picker}
  {@attach fromAction(dismissiblePopup)}
  ontoggle={() => {
    if (!picker.open) search("");
    else if (!hrefFor || focusOnOpen) searchField?.focus();
  }}>
  <summary
    class="button quiet choice-trigger"
    bind:this={trigger}
    aria-label={triggerLabel}
    aria-disabled={disabled}
    tabindex={disabled ? -1 : undefined}
    onclick={(event) => {
      if (disabled) event.preventDefault();
      // Keep the on-screen keyboard out of the way when tapping a list of links.
      focusOnOpen = !("pointerType" in event && event.pointerType === "touch");
    }}>
    {#if current?.iconSrc}
      {@render choiceIcon(current.iconSrc)}
    {/if}
    <span>{current?.label ?? label}</span>
    {#if count !== undefined}
      <span class="unread-badge" aria-hidden="true">{count}</span>
    {/if}
    <Icon name="chevron-down" size={14} />
  </summary>
  <fieldset class="choice-panel" {disabled}>
    <legend class="visually-hidden">{label}</legend>
    {#if searchPlaceholder}
      <input
        class="choice-search"
        type="search"
        bind:this={searchField}
        value={query}
        oninput={(event) => search(event.currentTarget.value)}
        aria-label={searchPlaceholder}
        placeholder={searchPlaceholder}
        autocomplete="off">
    {/if}
    {#if hiddenSelection && !hrefFor}
      <input type="radio" {name} value={hiddenSelection.value} checked hidden>
    {/if}
    <div class="choice-options" bind:this={optionList}>
      {#each matches as option (option.value)}
        {#if hrefFor}
          <div class="choice-option">
            <a
              href={hrefFor(option.value)}
              aria-current={option.value === current?.value ? "true" : undefined}
              data-sveltekit-reload>
              {#if option.iconSrc}
                {@render choiceIcon(option.iconSrc)}
              {/if}
              <span>{option.label}</span><Icon name="check" size={15} />
            </a>
            {@render linkAction?.(option, close)}
          </div>
        {:else}
          <label class="choice-option">
            <input
              type="radio"
              {name}
              value={option.value}
              checked={option.value === selected?.value}
              onchange={() => choose(option.value)}
              onclick={() => {
                requestAnimationFrame(() => {
                  if (picker?.open) close();
                });
              }}>
            <span>{option.label}<Icon name="check" size={15} /></span>
          </label>
        {/if}
      {:else}
        <p class="choice-empty" role="status">No matches</p>
      {/each}
    </div>
    {#if pageCount > 1}
      <div class="choice-pagination">
        <button
          class="button quiet"
          type="button"
          disabled={currentPage === 0}
          onclick={() => showPage(currentPage - 1)}>
          Previous
        </button>
        <span aria-live="polite">{offset + 1}–{offset + matches.length} of {total}</span>
        <button
          class="button quiet"
          type="button"
          disabled={currentPage + 1 === pageCount}
          onclick={() => showPage(currentPage + 1)}>
          Next
        </button>
      </div>
    {/if}
  </fieldset>
</details>

{#snippet choiceIcon(src: string)}
  <img
    class="choice-icon"
    {src}
    alt=""
    width="16"
    height="16"
    loading="lazy"
    decoding="async"
    {@attach hideBrokenImage}>
{/snippet}

<style>
.choice-picker {
  position: relative;
  min-width: 0;
}
.choice-trigger {
  display: flex;
  justify-content: space-between;
  width: 100%;
  list-style: none;
  cursor: pointer;
}
.choice-trigger::-webkit-details-marker {
  display: none;
}
.choice-trigger > span:first-of-type {
  flex: 1;
  text-align: start;
  overflow: hidden;
  text-overflow: ellipsis;
}
.choice-trigger > span:has(+ .unread-badge) {
  flex: 0 1 auto;
}
.choice-trigger > .unread-badge {
  flex: none;
  margin-inline: 0 auto;
}
.choice-icon {
  flex-shrink: 0;
  object-fit: contain;
}
.choice-trigger > :global(svg) {
  flex-shrink: 0;
  color: var(--muted);
}
.choice-trigger[aria-disabled="true"] {
  opacity: 0.6;
  cursor: default;
}
.choice-panel {
  position: absolute;
  z-index: 4;
  inset-block-start: calc(100% + 5px);
  inset-inline-end: 0;
  display: grid;
  gap: 5px;
  box-sizing: border-box;
  width: max-content;
  min-width: 100%;
  max-width: min(24rem, calc(100vw - 32px));
  margin: 0;
  padding: 5px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
  box-shadow: 0 5px 16px var(--shadow);
}
.inline .choice-panel {
  position: relative;
  inset: auto;
  width: 100%;
  margin-block-start: 5px;
  box-shadow: none;
}
.choice-search {
  min-width: 0;
  width: 100%;
  padding: 7px 8px;
  border: 1px solid var(--control-border);
  border-radius: 5px;
  background: var(--paper);
  color: var(--ink);
}
.choice-options {
  max-height: min(12rem, 32dvh);
  overflow: auto;
  overscroll-behavior: contain;
}
.choice-pagination {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 5px;
  font-size: 13px;
  color: var(--muted);
}
.choice-option {
  display: block;
  position: relative;
}
div.choice-option {
  display: flex;
  align-items: center;
}
.choice-option > a {
  min-width: 0;
  flex: 1;
}
.choice-option > input {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: 0;
  opacity: 0;
}
label.choice-option {
  cursor: pointer;
}
.choice-option > :is(span, a) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 32px;
  padding: 6px 8px;
  line-height: 1.3;
  border-radius: 5px;
  color: var(--ink);
  font-size: 13px;
  overflow-wrap: anywhere;
  text-decoration: none;
}
.choice-option :is(span, a) :global(svg) {
  flex-shrink: 0;
  visibility: hidden;
}
.choice-option a > span {
  flex: 1;
  text-wrap: pretty;
}
.choice-option:hover > :is(span, a),
.choice-option a[aria-current],
.choice-option input:checked + span {
  color: var(--green);
  background: var(--nav-active);
}
.choice-option input:checked + span :global(svg),
.choice-option a[aria-current] :global(svg) {
  visibility: visible;
}
.choice-option input:focus-visible + span,
.choice-option a:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.choice-empty {
  margin: 6px 8px;
  color: var(--muted);
  font-size: 13px;
}
@media (max-width: 550px) {
  .choice-trigger {
    min-height: 44px;
  }
  .choice-options {
    max-height: min(14rem, 32dvh);
  }
  .choice-option > :is(span, a) {
    min-height: 40px;
  }
  .choice-search {
    font-size: 16px;
  }
  .choice-picker:not(.inline) .choice-panel {
    inset-inline: 0 auto;
  }
}
</style>
