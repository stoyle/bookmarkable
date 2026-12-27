<script lang="ts">
import { enhance, type SubmitFunction } from "$app/forms";
import { fromAction } from "svelte/attachments";
import { tick } from "svelte";
import { dismissibleDialog } from "./popup-dismissal.ts";
import { collectionChoices, type Collection } from "./collections.ts";
import { libraryUrl, type LibraryFilters } from "./library-url.ts";
import Icon from "./Icon.svelte";
import ChoicePicker from "./ChoicePicker.svelte";
import CollectionIconPicker from "./CollectionIconPicker.svelte";
import ConfirmationActions from "./ConfirmationActions.svelte";

let {
  items,
  counts,
  nested,
  filters,
  actionUrl,
}: {
  items: Collection[];
  counts: Record<string, number>;
  nested: Record<string, number>;
  filters: LibraryFilters;
  actionUrl: (action: string) => string;
} = $props();
const active = $derived(items.find((item) => item.id === filters.collection));
const options = $derived([
  { value: "", label: "All collections" },
  { value: "unfiled", label: "Unfiled" },
  ...collectionChoices(items).slice(1),
]);
let dialog: HTMLDialogElement;
let revision = $state(0);
let mode = $state<"create" | "edit" | "remove" | "move">("create");
let target = $state("");
let editId = $state("");
const editing = $derived(items.find((item) => item.id === editId));
let destination = $state("");
let error = $state("");
let busy = $state(false);
const titles = {
  create: "New collection",
  edit: "Edit collection",
  remove: "Remove collection?",
  move: "Move bookmark",
};
const parents = $derived(
  collectionChoices(
    items.filter(
      (item) => mode !== "edit" || (item.id !== editId && !item.ancestors.includes(editId)),
    ),
    "Top level",
  ),
);

async function open(next: typeof mode) {
  revision++;
  mode = next;
  error = "";
  if (next === "edit") destination = editing?.parent_id ?? "";
  if (next === "create") destination = active?.id ?? "";
  await tick();
  if (!dialog.open) dialog.showModal();
}

export function edit(id: string) {
  editId = id;
  void open("edit");
}

export function move(id: string, current: string | null) {
  target = id;
  destination = current ?? "";
  void open("move");
}
const submit: SubmitFunction = ({ cancel }) => {
  if (busy) return cancel();
  busy = true;
  error = "";
  return async ({ result, update }) => {
    try {
      if (result.type === "failure" || result.type === "error") {
        error =
          result.type === "failure" && typeof result.data?.error === "string"
            ? result.data.error
            : "Could not save changes.";
        return;
      }
      dialog.close();
      await update({ reset: false });
    } finally {
      busy = false;
    }
  };
};
</script>

{#if filters.view === "library"}
  <div class="collections">
    <ChoicePicker
      name="collection"
      label="Collection"
      {options}
      value={filters.collection ?? ""}
      hrefFor={(collection) => libraryUrl({ ...filters, collection, tree: undefined, page: 1 })}
      searchPlaceholder={items.length > 8 ? "Find collection" : undefined}
      pageSize={30}>
      {#snippet linkAction(option, close)}
        <small class="count">{(counts[option.value] ?? 0) + (nested[option.value] ?? 0)}</small>
        {#if option.value && option.value !== "unfiled"}
          <button
            type="button"
            class="button icon-only edit-option"
            aria-label={`Edit collection: ${option.label}`}
            title="Edit collection"
            onclick={() => {
              close();
              edit(option.value);
            }}>
            <Icon name="edit" size={15} />
          </button>
        {/if}
      {/snippet}
    </ChoicePicker>
    {#if active}
      <button
        class="button quiet"
        type="button"
        title="Edit collection"
        aria-label="Edit collection"
        onclick={() => active && edit(active.id)}>
        <Icon name="edit" size={16} /><span>Edit</span>
      </button>
    {/if}
    <button
      class="button quiet"
      type="button"
      title="New collection"
      aria-label="New collection"
      onclick={() => open("create")}>
      <Icon name="plus" size={16} /><span>Collection</span>
    </button>
  </div>
{/if}

<dialog
  bind:this={dialog}
  class="app-dialog"
  aria-labelledby="collection-heading"
  {@attach fromAction(dismissibleDialog, () => () => !busy)}>
  <header class="dialog-heading">
    <h2 id="collection-heading">{titles[mode]}</h2>
    <button
      type="button"
      class="button icon-only"
      aria-label="Close"
      disabled={busy}
      onclick={() => dialog.close()}>
      <Icon name="close" size={17} />
    </button>
  </header>
  {#key revision}
    <form
      method="POST"
      action={actionUrl(
        mode === "move" ? "move" : mode === "remove" ? "removeCollection" : "collection",
      )}
      class="save-form"
      {@attach enhance(submit)}>
      {#if mode === "move"}
        <input type="hidden" name="ids" value={target}>
        <ChoicePicker
          name="collection"
          label="Destination"
          options={collectionChoices(items)}
          bind:value={destination}
          inline
          searchPlaceholder={items.length > 8 ? "Find collection" : undefined}
          pageSize={30} />
        <button type="submit" class="button primary" disabled={busy}>Move</button>
      {:else if mode === "remove"}
        <input type="hidden" name="id" value={editId}>
        <p>
          Bookmarks in <strong>{editing?.name}</strong> will move to Unfiled. All links and tags
          will be kept.
        </p>
        <ConfirmationActions
          label="Remove collection"
          name="confirm"
          value="yes"
          disabled={busy}
          oncancel={() => open("edit")} />
      {:else}
        <input type="hidden" name="id" value={mode === "edit" ? editId : ""}>
        <label class="name"
          >Name<input
            type="text"
            name="name"
            value={mode === "edit" ? editing?.name : ""}
            required
            maxlength="160"></label
        >
        <CollectionIconPicker initial={mode === "edit" ? editing?.icon : ""} />
        <span class="field-label">Parent collection</span>
        <ChoicePicker
          name="parent"
          label="Parent collection"
          options={parents}
          bind:value={destination}
          inline
          searchPlaceholder={items.length > 8 ? "Find collection" : undefined}
          pageSize={30} />
        <footer class="dialog-actions">
          {#if mode === "edit"}
            <button
              class="button quiet destructive"
              type="button"
              disabled={busy}
              onclick={() => open("remove")}>
              Remove…
            </button>
          {/if}
          <button type="submit" class="button primary" disabled={busy}>
            {mode === "edit" ? "Save changes" : "Create collection"}
          </button>
        </footer>
      {/if}
      {#if error}
        <p class="status failure" role="alert">{error}</p>
      {/if}
    </form>
  {/key}
</dialog>

<style>
.collections {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.collections :global(.choice-picker) {
  max-width: min(340px, 52vw);
}
.collections :global(.choice-panel) {
  inset-inline: 0 auto;
}
.count {
  color: var(--muted);
  font-variant-numeric: tabular-nums;
  padding-inline: 6px;
}
.collections .edit-option {
  border-color: transparent;
  flex: none;
}
@media (max-width: 700px) {
  .collections button {
    min-height: 40px;
    min-width: 40px;
  }
}
.name input {
  display: block;
  width: 100%;
  margin-top: 6px;
  padding: 8px 10px;
  border: 1px solid var(--control-border);
  background: var(--surface);
  color: var(--ink);
  border-radius: 8px;
}
.dialog-actions {
  margin-top: 10px;
  justify-content: space-between;
}
.dialog-actions button:last-child {
  margin-left: auto;
}
@media (max-width: 650px) {
  .collections button span {
    display: none;
  }
}
</style>
