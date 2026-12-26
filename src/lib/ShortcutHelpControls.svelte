<script lang="ts">
import Icon from "./Icon.svelte";
import { openCommandPalette } from "./navigation-commands.ts";

let {
  show,
  mobilePalette = false,
}: {
  show: () => void;
  mobilePalette?: boolean;
} = $props();
</script>

<button
  class="button icon-only shortcuts-trigger"
  type="button"
  aria-label="Keyboard shortcuts"
  title="Keyboard shortcuts"
  onclick={show}>
  <Icon name="keyboard" size={17} />
</button>
{#if mobilePalette}
  <button
    class="button icon-only palette-trigger"
    type="button"
    aria-label="Open command palette"
    title="Go to"
    onclick={openCommandPalette}>
    <Icon name="search" size={17} />
  </button>
{/if}

<style>
.palette-trigger {
  display: none;
}
@media (max-width: 700px), (hover: none) and (pointer: coarse) {
  .shortcuts-trigger {
    display: none;
  }
}
@media (max-width: 700px) {
  .palette-trigger {
    display: inline-flex;
    min-width: 44px;
    min-height: 44px;
  }
}
</style>
