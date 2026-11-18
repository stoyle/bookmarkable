<script lang="ts">
import { onMount } from "svelte";
import Icon from "./Icon.svelte";

let { compact = false }: { compact?: boolean } = $props();
let dark = $state(false);
let label = $derived(dark ? "Switch to light mode" : "Switch to dark mode");

onMount(() => {
  dark = document.documentElement.dataset.theme === "dark";

  function sync(event: StorageEvent) {
    if (event.key !== "bookmarkable-theme" && event.key !== null) return;
    apply(event.newValue === "dark");
  }

  window.addEventListener("storage", sync);
  return () => window.removeEventListener("storage", sync);
});

function apply(enabled: boolean) {
  dark = enabled;
  document.documentElement.dataset.theme = enabled ? "dark" : "light";
}

function toggle() {
  apply(!dark);
  try {
    localStorage.setItem("bookmarkable-theme", dark ? "dark" : "light");
  } catch {
    // The selected theme still applies to the current page.
  }
}
</script>

<button
  type="button"
  class="button quiet theme-toggle"
  class:theme-compact={compact}
  title={label}
  onclick={toggle}
>
  <Icon name={dark ? "sun" : "moon"} size={16} />
  <span class:visually-hidden={compact}>{label}</span>
</button>
