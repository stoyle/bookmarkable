<script lang="ts">
import { enhance } from "$app/forms";
import Icon from "./Icon.svelte";
import { dismissiblePopup } from "./popup-dismissal.ts";

let { id, trashed, action, from, label, inline = false }: {
  id: string;
  trashed: boolean;
  action: string;
  from: string;
  label?: string;
  inline?: boolean;
} = $props();

let open = $state(false);
</script>

{#if inline}
  {@render actions()}
{:else}
  <details class="bookmark-actions" bind:open use:dismissiblePopup>
    <summary class="button icon-only" title="Manage bookmark"
      aria-label={label ? `Manage bookmark: ${label}` : "Manage bookmark"}>
      <Icon name="more" size={17} />
    </summary>
    {@render actions()}
  </details>
{/if}

{#snippet actions()}
  <form class:lifecycle-actions={inline} method="POST" {action}
  use:enhance={() => async ({ update }) => {
    open = false;
    await update();
  }}>
  <input type="hidden" name="id" value={id}>
  <input type="hidden" name="from" value={from}>
  <button name="action" value={trashed ? "restore" : "trash"}
    class="button quiet">
      {trashed ? "Restore from Trash" : "Move to Trash"}
    </button>
</form>
{/snippet}
