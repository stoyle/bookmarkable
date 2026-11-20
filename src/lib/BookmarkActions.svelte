<script lang="ts">
import { enhance } from "$app/forms";
import Icon from "./Icon.svelte";
import { dismissiblePopup } from "./popup-dismissal.ts";
import type { LifecycleAction } from "./bookmark-input.ts";

let { id, archived, trashed, action, from, label, inline = false }: {
  id: string;
  archived: boolean;
  trashed: boolean;
  action: string;
  from: string;
  label?: string;
  inline?: boolean;
} = $props();

let open = $state(false);
let buttons = $derived<{ command: LifecycleAction; label: string }[]>(
  trashed ? [{ command: "restore", label: "Restore from Trash" }] : [
    archived
      ? { command: "unarchive", label: "Restore to library" }
      : { command: "archive", label: "Archive" },
    { command: "trash", label: "Move to Trash" },
  ],
);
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
    {#each buttons as button (button.command)}
      <button name="action" value={button.command} class="button quiet">{button.label}</button>
    {/each}
  </form>
{/snippet}
