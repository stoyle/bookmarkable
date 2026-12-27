<script lang="ts">
import { fromAction } from "svelte/attachments";
import { enhance } from "$app/forms";
import Icon from "./Icon.svelte";
import { dismissiblePopup } from "./popup-dismissal.ts";
import { bookmarkTrashKey } from "./shortcuts.ts";

let {
  id,
  trashed,
  action,
  from,
  label,
  move,
  editTags,
  beforeChange,
  inline = false,
}: {
  id: string;
  trashed: boolean;
  action: string;
  from: string;
  label?: string;
  move?: () => void;
  editTags?: (trigger: HTMLElement) => void;
  beforeChange?: () => (() => void) | undefined;
  inline?: boolean;
} = $props();

let open = $state(false);
let submitting = $state(false);
let summary = $state<HTMLElement>();
</script>

{#if inline}
  {@render actions()}
{:else}
  <details class="bookmark-actions" bind:open {@attach fromAction(dismissiblePopup)}>
    <summary
      class="button icon-only"
      title="Manage bookmark"
      bind:this={summary}
      aria-label={label ? `Manage bookmark: ${label}` : "Manage bookmark"}>
      <Icon name="more" size={17} />
    </summary>
    {@render actions()}
  </details>
{/if}

{#snippet actions()}
  <form
    class={{ "lifecycle-actions": inline }}
    method="POST"
    {action}
    {@attach enhance(({ cancel }) => {
      if (submitting) return cancel();
      const restore = beforeChange?.();
      submitting = true;
      return async ({ result, update }) => {
        try {
          await update();
          if (result.type === "success") restore?.();
        } finally {
          open = false;
          submitting = false;
        }
      };
    })}>
    <input type="hidden" name="id" value={id}>
    <input type="hidden" name="from" value={from}>
    {#if move && !trashed}
      <button
        type="button"
        class="button quiet"
        onclick={() => {
          open = false;
          move?.();
        }}>
        <Icon name="folder" size={16} /> Move to collection
      </button>
    {/if}
    {#if editTags && !trashed && !inline}
      <button
        type="button"
        class="button quiet"
        onclick={() => {
          open = false;
          if (summary) editTags?.(summary);
        }}>
        <Icon name="tag" size={16} /> Edit tags
      </button>
    {/if}
    <button
      type="submit"
      name="action"
      value={trashed ? "restore" : "trash"}
      disabled={submitting}
      aria-keyshortcuts={trashed ? undefined : bookmarkTrashKey.toUpperCase()}
      class="button quiet">
      {#if !inline}
        <Icon name={trashed ? "arrow-left" : "trash"} size={16} />
      {/if}
      {submitting
        ? trashed
          ? "Restoring…"
          : "Moving to Trash…"
        : trashed
          ? "Restore from Trash"
          : "Move to Trash"}
    </button>
  </form>
{/snippet}
