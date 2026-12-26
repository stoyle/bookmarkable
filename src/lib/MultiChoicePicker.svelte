<script lang="ts">
import { fromAction } from "svelte/attachments";
import Icon from "./Icon.svelte";
import { type Choice, searchChoices } from "./choice-picker.ts";
import { dismissiblePopup } from "./popup-dismissal.ts";

let {
  name,
  label,
  options,
  value = $bindable(),
  onchange,
}: {
  name: string;
  label: string;
  options: Choice<string>[];
  value: string[];
  onchange: () => void;
} = $props();
let query = $state("");
let search: HTMLInputElement;
let { matches } = $derived(searchChoices(options, value[0] ?? "", query));
let summary = $derived(
  value.length === 1
    ? value[0] === "all"
      ? "All feeds"
      : (options.find((option) => option.value === value[0])?.label ?? "1 selected")
    : value.length
      ? `${value.length} selected`
      : "Choose feeds or folders",
);

function choose(id: string, checked: boolean) {
  value =
    id === "all"
      ? checked
        ? ["all"]
        : []
      : checked
        ? [...value.filter((entry) => entry !== "all"), id]
        : value.filter((entry) => entry !== id);
  onchange();
}
</script>

{#each value as selected (selected)}
  <input type="hidden" {name} value={selected}>
{/each}
<details
  class="multi-picker"
  {@attach fromAction(dismissiblePopup)}
  ontoggle={(event) => {
    if (event.currentTarget.open) search.focus();
    else query = "";
  }}>
  <summary class="button quiet" aria-label={`${label}: ${summary}`}>
    <span>{label} · {summary}</span><Icon name="chevron-down" size={14} />
  </summary>
  <fieldset>
    <legend class="visually-hidden">{label}</legend>
    <input
      type="search"
      bind:this={search}
      bind:value={query}
      placeholder="Search feeds and folders"
      aria-label="Search feeds and folders"
      onkeydown={(event) => {
        if (event.key === "Enter") event.preventDefault();
      }}>
    <label>
      <input
        type="checkbox"
        checked={value.includes("all")}
        onchange={(event) => choose("all", event.currentTarget.checked)}>
      All feeds
    </label>
    <div class="multi-choices">
      {#each matches as option (option.value)}
        <label>
          <input
            type="checkbox"
            checked={value.includes(option.value)}
            onchange={(event) => choose(option.value, event.currentTarget.checked)}>
          <span>{option.label}</span>
        </label>
      {:else}
        <p role="status">No matches</p>
      {/each}
    </div>
  </fieldset>
</details>

<style>
.multi-picker summary {
  max-width: 100%;
  white-space: normal;
  text-align: start;
}
.multi-picker fieldset {
  display: grid;
  gap: 4px;
  min-width: 0;
  margin: 6px 0 0;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 8px;
}
.multi-picker input[type="search"] {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--control-border);
  border-radius: 6px;
  background: var(--surface);
  color: var(--ink);
}
.multi-choices {
  max-height: 14rem;
  overflow-y: auto;
}
.multi-picker label {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 3px 6px;
  min-height: 34px;
  cursor: pointer;
  overflow-wrap: anywhere;
}
</style>
