<script lang="ts">
import Icon from "./Icon.svelte";
import { assetModes, type ReaderAssets } from "./reader-assets.ts";

let { action, mode, filtering, inline = false }: {
  action: string;
  mode: ReaderAssets;
  filtering: boolean;
  inline?: boolean;
} = $props();
let current = $derived(assetModes.find(({ value }) => value === mode));
</script>

<details class="asset-picker" class:inline>
  <summary class="button quiet" title="Reader privacy"
    aria-label={`Reader privacy: ${current?.label}`}>
    <span>{current?.label}</span><Icon name="chevron-down" size={14} />
  </summary>
  <!-- Submit the document so the browser receives the CSP for the new mode. -->
  <form method="POST" {action}>
    {#each assetModes as option (option.value)}
      <button type="submit" name="mode" value={option.value} aria-pressed={option.value === mode}>
        <span><strong>{option.label}</strong><small>{option.detail}</small></span>
        {#if option.value === mode}<Icon name="check" size={16} />{/if}
      </button>
    {/each}
    <button type="submit" name="filter" value={filtering ? "off" : "on"} aria-pressed={filtering}>
      <span><strong>Filter known trackers</strong><small>Applies to Proxied and Direct</small></span>
      {#if filtering}<Icon name="check" size={16} />{/if}
    </button>
  </form>
</details>

<style>
.asset-picker {
  position: relative;
}
summary {
  list-style: none;
  cursor: pointer;
  min-height: 36px;
}
summary::-webkit-details-marker {
  display: none;
}
form {
  position: absolute;
  z-index: 4;
  inset: calc(100% + 5px) 0 auto auto;
  display: grid;
  gap: 3px;
  width: min(245px, calc(100vw - 32px));
  padding: 5px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
  box-shadow: 0 5px 16px var(--shadow);
}
.inline form {
  position: static;
  width: 100%;
  margin-block-start: 5px;
  box-shadow: none;
}
form button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 9px;
  border: 0;
  border-radius: 5px;
  color: var(--ink);
  background: transparent;
  text-align: start;
  cursor: pointer;
}
form button:hover,
form button[aria-pressed="true"] {
  background: var(--nav-active);
  color: var(--green);
}
small {
  display: block;
  color: var(--muted);
}
@media (max-width: 700px) {
  summary {
    min-height: 44px;
  }
  .asset-picker:not(.inline) form {
    inset-inline: 0 auto;
  }
}
</style>
