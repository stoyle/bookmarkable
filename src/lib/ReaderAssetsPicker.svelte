<script lang="ts">
import { enhance, type SubmitFunction } from "$app/forms";
import Icon from "./Icon.svelte";
import { focusAdjacent } from "./shortcuts.ts";
import { dismissiblePopup } from "./popup-dismissal.ts";
import { assetModes, type ReaderAssets } from "./reader-assets.ts";
import type { ReaderStyle } from "./reader-style.ts";

let {
  action,
  mode,
  filtering,
  layout,
  showMode = false,
  liveTextOnly = false,
  onToggle,
  element = $bindable<HTMLDetailsElement>(),
  open = $bindable(false),
}: {
  action: string;
  mode: ReaderAssets;
  filtering: boolean;
  layout?: { current: ReaderStyle; action?: string };
  showMode?: boolean;
  liveTextOnly?: boolean;
  onToggle?: () => void;
  element?: HTMLDetailsElement;
  open?: boolean;
} = $props();
const layouts = [
  { value: "reader", label: "Reader view" },
  { value: "original", label: "Original layout" },
] as const;
let modeLabel = $derived(assetModes.find(({ value }) => value === mode)?.label);
let current = $derived(
  liveTextOnly
    ? "Live text"
    : layout
    ? mode === "private"
      ? "Private Reader"
      : showMode
      ? modeLabel
      : layouts.find(({ value }) => value === layout.current)?.label
    : modeLabel,
);
let menuLabel = $derived(
  layout ? "Reader layout and privacy" : "Reader privacy",
);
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
  const left = layout || matchMedia("(max-width: 700px)").matches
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
      event.defaultPrevented || event.isComposing || event.altKey ||
      event.ctrlKey || event.metaKey || event.shiftKey ||
      (event.key !== "ArrowDown" && event.key !== "ArrowUp")
    ) return;
    if (!picker.open) {
      onToggle?.();
      picker.open = true;
      alignPanel();
    }
    const step = event.key === "ArrowDown" ? 1 : -1;
    if (
      focusAdjacent(
        panel.querySelectorAll("button"),
        step,
        document.activeElement,
      )
    ) {
      event.preventDefault();
    }
  };
  picker.addEventListener("keydown", navigate);
  return () => picker.removeEventListener("keydown", navigate);
});
</script>

<svelte:window onresize={alignPanel} />

<details class="asset-picker" class:toolbar={layout} bind:this={element}
  bind:open use:dismissiblePopup ontoggle={alignPanel}>
  <summary class="button quiet" title={menuLabel}
    aria-label={`${menuLabel}: ${current}`} onclick={onToggle}>
    {#if layout}
      <span class="reader-layout-icon"><Icon name={layout.current === "reader" ? "book" : "sidebar"} size={17} /></span>
    {/if}
    <span class:reader-layout-label={layout && !showMode}>{current}</span><Icon name="chevron-down" size={14} />
  </summary>
  <div class="asset-panel" bind:this={panel}>
    {#if layout?.action}
      <form method="POST" action={layout.action} aria-label="Article layout"
        use:enhance={() => async ({ update }) => {
          await update();
          open = false;
          element?.querySelector("summary")?.focus();
        }}>
        <span class="section-label">Layout</span>
        {#each layouts as option (option.value)}
          <button type="submit" name="style" value={option.value} aria-pressed={option.value === layout.current}
            aria-keyshortcuts={option.value !== layout.current ? "L" : undefined}>
            <strong>{option.label}</strong>
            {#if option.value === layout.current}<Icon name="check" size={16} />{/if}
          </button>
        {/each}
      </form>
    {/if}
    <form method="POST" {action} aria-label="Publisher assets" use:enhance={changeAssets}>
    {#if layout}<span class="section-label">Publisher assets</span>{/if}
    {#if liveTextOnly}<small class="section-label">This publisher allows live text only.</small>{/if}
    {#each assetModes as option (option.value)}
      <button type="submit" name="mode" value={option.value} aria-pressed={option.value === mode} aria-keyshortcuts={option.shortcut} disabled={changingAssets}>
        <span><strong>{option.label}</strong><small>{option.detail}</small></span>
        {#if option.value === mode}<Icon name="check" size={16} />{/if}
      </button>
    {/each}
    <button type="submit" name="filter" value={filtering ? "off" : "on"} aria-pressed={filtering} disabled={changingAssets}>
      <span><strong>Filter known trackers</strong><small>Applies to Proxied and Direct</small></span>
      {#if filtering}<Icon name="check" size={16} />{/if}
    </button>
    </form>
    {#if assetError}<p class="status failure" role="alert">{assetError}</p>{/if}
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
.section-label {
  color: var(--muted);
  font-size: 12px;
  font-weight: 650;
  padding-inline: 9px;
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
