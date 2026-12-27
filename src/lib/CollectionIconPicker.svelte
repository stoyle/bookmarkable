<script lang="ts">
import { untrack } from "svelte";
import Icon from "./Icon.svelte";

let { initial = "" }: { initial?: string } = $props();
const choices = [
  ["", "Default folder"],
  ["📚", "Books"],
  ["💼", "Work"],
  ["📰", "News"],
  ["💻", "Code"],
  ["🔬", "Science"],
  ["🎨", "Art"],
  ["🎵", "Music"],
  ["✈️", "Travel"],
  ["🍳", "Cooking"],
  ["🏠", "Home"],
  ["🌱", "Nature"],
  ["🛒", "Shopping"],
  ["custom", "Custom icon"],
];
const original = untrack(() => initial);
const preset = choices.some(([value]) => value !== "custom" && value === original);
let selected = $state(preset ? original : "custom");
let custom = $state(preset ? "" : original);
const caption = $derived(choices.find(([value]) => value === selected)?.[1]);
</script>

<fieldset>
  <legend>Icon <span>{caption}</span></legend>
  <div class="icons">
    {#each choices as [value, label] (value)}
      <label title={label}>
        <input type="radio" name="icon-choice" aria-label={label} {value} bind:group={selected}>
        {#if value === "custom"}
          <Icon name="edit" size={18} />
        {:else if value}
          <span aria-hidden="true">{value}</span>
        {:else}
          <Icon name="folder" size={19} />
        {/if}
      </label>
    {/each}
  </div>
  {#if selected === "custom"}
    <input
      type="text"
      name="icon"
      aria-label="Custom icon"
      placeholder="Type or paste an emoji"
      maxlength="12"
      bind:value={custom}>
  {:else}
    <input type="hidden" name="icon" value={selected}>
  {/if}
</fieldset>

<style>
fieldset {
  margin: 4px 0;
  padding: 0;
  border: 0;
  min-width: 0;
}
legend {
  padding: 0;
  margin-bottom: 6px;
  font-size: 14px;
  font-weight: 650;
}
legend span {
  font-size: 13px;
  font-weight: 400;
  color: var(--muted);
  margin-left: 4px;
}
.icons {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
}
.icons label {
  position: relative;
  display: grid;
  place-items: center;
  min-height: 42px;
  color: var(--green);
  border: 1px solid transparent;
  border-radius: 8px;
  cursor: pointer;
}
.icons span {
  font-size: 21px;
  line-height: 1;
}
.icons label:hover {
  background: var(--accent);
}
.icons label:has(:checked) {
  border-color: var(--green);
  background: var(--nav-active);
}
.icons label:has(:focus-visible) {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
input[type="radio"] {
  position: absolute;
  inset: 0;
  opacity: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  cursor: pointer;
}
input[type="text"] {
  width: 100%;
  padding: 8px 10px;
  margin-top: 8px;
  color: var(--ink);
  border: 1px solid var(--control-border);
  background: var(--surface);
  border-radius: 8px;
}
@media (max-width: 350px) {
  .icons {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
}
</style>
