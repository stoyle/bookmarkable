<script lang="ts">
import { fromAction } from "svelte/attachments";
import { enhance } from "$app/forms";
import Icon from "./Icon.svelte";

let {
  id,
  label = "article",
  starred,
  action,
  beforeSave,
  button = $bindable(),
}: {
  id: string;
  label?: string;
  starred: boolean;
  action: string;
  beforeSave?: () => (() => void) | undefined;
  button?: HTMLButtonElement;
} = $props();
let saving = $state(false);
</script>

<form
  method="POST"
  {action}
  {@attach fromAction(enhance, () => ({ cancel }) => {
    if (saving) return cancel();
    saving = true;
    const restoreFocus = beforeSave?.();
    return async ({ result, update }) => {
      try {
        await update({ reset: false });
        if (result.type === "success") restoreFocus?.();
      } finally {
        saving = false;
      }
    };
  })}>
  <input type="hidden" name="id" value={id}>
  <input type="hidden" name="starred" value={String(!starred)}>
  <button
    type="submit"
    class="button icon-only"
    data-bookmark-star
    bind:this={button}
    aria-label={`Star: ${label}`}
    aria-pressed={starred}
    aria-keyshortcuts="S"
    title={starred ? "Unstar" : "Star"}
    aria-disabled={saving}>
    <Icon name={starred ? "star-filled" : "star"} size={17} />
  </button>
</form>
