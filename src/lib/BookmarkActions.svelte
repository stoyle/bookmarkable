<script lang="ts">
import { enhance } from "$app/forms";
import type { LifecycleAction } from "./bookmark-input.ts";

let { id, archived, trashed, action, from }: {
  id: string;
  archived: boolean;
  trashed: boolean;
  action: string;
  from: string;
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

<details class="bookmark-actions" bind:open>
  <summary class="button quiet" aria-label="Manage bookmark">Manage</summary>
  <form method="POST" {action} use:enhance={() => async ({ update }) => {
    open = false;
    await update();
  }}>
    <input type="hidden" name="id" value={id}>
    <input type="hidden" name="from" value={from}>
    {#each buttons as button (button.command)}
      <button name="action" value={button.command} class="button quiet">{button.label}</button>
    {/each}
  </form>
</details>
