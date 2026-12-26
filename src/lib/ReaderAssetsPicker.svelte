<script lang="ts">
import { fromAction } from "svelte/attachments";
import { enhance, type SubmitFunction } from "$app/forms";
import Icon from "./Icon.svelte";
import { focusAdjacent } from "./shortcuts.ts";
import { dismissiblePopup } from "./popup-dismissal.ts";
import { assetModes, type ReaderAssets } from "./reader-assets.ts";

let {
  action,
  mode,
  filtering,
  toolbar = false,
  onToggle,
  element = $bindable<HTMLDetailsElement>(),
  open = $bindable(false),
}: {
  action: string;
  mode: ReaderAssets;
  filtering: boolean;
  toolbar?: boolean;
  onToggle?: () => void;
  element?: HTMLDetailsElement;
  open?: boolean;
} = $props();
let current = $derived(assetModes.find(({ value }) => value === mode)?.label);
let menuLabel = $derived(toolbar ? "Reader mode" : "Reader privacy");
let panel: HTMLDivElement;
let changingAssets = $state(false);
let assetError = $state("");

const changeAssets: SubmitFunction = ({ cancel }) => {
  if (changingAssets) return cancel();
  changingAssets = true;
  assetError = "";
  return ({ result }) => {
    if (result.type === "redirect") {
      // A client-side navigation would keep the old document's asset policy.
      window.location.assign(result.location);
      return;
    }
    changingAssets = false;
    assetError =
      result.type === "failure" && typeof result.data?.error === "string"
        ? result.data.error
        : "Couldn’t change reader privacy. Try again.";
  };
};

function alignPanel() {
  if (!element?.open || !panel) return;
  const anchor = element.getBoundingClientRect();
  const right = document.documentElement.clientWidth - panel.offsetWidth - 8;
  const left =
    toolbar || matchMedia("(max-width: 700px)").matches
      ? anchor.left
      : anchor.right - panel.offsetWidth;
  panel.style.left = `${Math.max(8, Math.min(left, right)) - anchor.left}px`;
  panel.style.right = "auto";
}
$effect(() => {
  const picker = element;
  if (!picker) return;
  const navigate = (event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      (event.key !== "ArrowDown" && event.key !== "ArrowUp")
    )
      return;
    if (!picker.open) {
      onToggle?.();
      picker.open = true;
      alignPanel();
    }
    const step = event.key === "ArrowDown" ? 1 : -1;
    if (focusAdjacent(panel.querySelectorAll("button"), step, document.activeElement)) {
      event.preventDefault();
    }
  };
  picker.addEventListener("keydown", navigate);
  return () => picker.removeEventListener("keydown", navigate);
});
</script>

<svelte:window onresize={alignPanel} />

<details
  class={["asset-picker", { toolbar }]}
  bind:this={element}
  bind:open
  {@attach fromAction(dismissiblePopup)}
  ontoggle={alignPanel}>
  <summary
    class="button quiet"
    title={menuLabel}
    aria-label={`${menuLabel}: ${current}`}
    onclick={onToggle}>
    {#if toolbar}
      <span class="reader-layout-icon"
        ><Icon name={mode === "private" ? "book" : "sidebar"} size={17} /></span
      >
    {/if}
    <span class={{ "reader-layout-label": toolbar }}>{current}</span>
    <span class={{ "reader-mode-chevron": toolbar }}><Icon name="chevron-down" size={14} /></span>
  </summary>
  <div class="asset-panel" bind:this={panel}>
    <form
      method="POST"
      {action}
      aria-label="Publisher assets"
      {@attach fromAction(enhance, () => changeAssets)}>
      {#each assetModes as option (option.value)}
        <button
          type="submit"
          name="mode"
          value={option.value}
          aria-pressed={option.value === mode}
          aria-keyshortcuts={option.shortcut}
          disabled={changingAssets}>
          <span><strong>{option.label}</strong><small>{option.detail}</small></span>
          {#if option.value === mode}
            <Icon name="check" size={16} />
          {/if}
        </button>
      {/each}
      <button
        type="submit"
        name="filter"
        value={filtering ? "off" : "on"}
        aria-pressed={filtering}
        disabled={changingAssets}>
        <span
          ><strong>Filter known trackers</strong><small>Applies to Proxied and Direct</small></span
        >
        {#if filtering}
          <Icon name="check" size={16} />
        {/if}
      </button>
    </form>
    {#if assetError}
      <p class="status failure" role="alert">{assetError}</p>
    {/if}
  </div>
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
.asset-picker:not(.toolbar) summary > span:last-child {
  display: flex;
  color: var(--muted);
}
.asset-panel {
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
.toolbar .asset-panel {
  inset: calc(100% + 4px) auto auto 0;
  width: min(270px, calc(100vw - 16px));
  max-height: calc(100dvh - 105px);
  overflow: auto;
  overscroll-behavior: contain;
  gap: 8px;
}
form {
  display: grid;
  gap: 3px;
  margin: 0;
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
  .asset-picker:not(.toolbar) .asset-panel {
    inset-inline: 0 auto;
  }
}
</style>
