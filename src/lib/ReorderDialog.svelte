<script lang="ts">
import { enhance, type SubmitFunction } from "$app/forms";
import { fromAction } from "svelte/attachments";
import { tick } from "svelte";
import { z } from "zod";
import Icon from "./Icon.svelte";
import { dismissibleDialog } from "./popup-dismissal.ts";
import { reorderDrag } from "./reorder-drag.ts";

let {
  actionUrl,
  kind,
  parent = "",
}: {
  actionUrl: (action: string) => string;
  kind: "pins" | "collections";
  parent?: string;
} = $props();
const heading = $derived(`Reorder ${kind}`);
const orderSchema = z.object({
  revision: z.string(),
  items: z.array(z.object({ id: z.uuid(), title: z.string(), domain: z.string().optional() })),
});
let dialog: HTMLDialogElement;
let list = $state<HTMLOListElement>();
let order = $state.raw<z.infer<typeof orderSchema>>();
let loading = $state(false);
let saving = $state(false);
let error = $state("");
let announcement = $state("");
let original = $state("");
const ids = $derived(order?.items.map((item) => item.id).join(",") ?? "");

const open: SubmitFunction = ({ cancel }) => {
  if (loading || saving) return cancel();
  loading = true;
  order = undefined;
  announcement = error = "";
  dialog.showModal();
  return ({ result }) => {
    loading = false;
    if (!dialog.open) return;
    const parsed = orderSchema.safeParse(result.type === "success" && result.data?.order);
    if (!parsed.success) {
      error = `Could not load ${kind}. Close and try again.`;
      return;
    }
    order = parsed.data;
    original = ids;
  };
};

function move(from: number, to: number) {
  if (!order || saving || from === to || to < 0 || to >= order.items.length) return;
  const items = order.items.slice();
  const [item] = items.splice(from, 1);
  items.splice(to, 0, item);
  order = { ...order, items };
  announcement = `${item.title}, position ${to + 1} of ${items.length}`;
  void tick().then(() => list?.children[to]?.scrollIntoView({ block: "nearest" }));
}

const save: SubmitFunction = ({ cancel }) => {
  if (saving || !order || original === ids) return cancel();
  saving = true;
  error = "";
  return async ({ result, update }) => {
    try {
      if (result.type !== "success") {
        error =
          result.type === "failure" && typeof result.data?.error === "string"
            ? result.data.error
            : "Could not save the order. Try again.";
        return;
      }
      dialog.close();
      await update({ reset: false });
    } finally {
      saving = false;
    }
  };
};
</script>

<form
  method="POST"
  action={actionUrl(kind === "pins" ? "pinOrder" : "collectionOrder")}
  {@attach enhance(open)}>
  <input name="parent" type="hidden" value={parent}>
  <button
    type="submit"
    class="button quiet reorder"
    title={heading}
    aria-label={heading}
    disabled={loading || saving}>
    <Icon name="grip" size={17} /><span>Reorder</span>
  </button>
</form>

<dialog
  bind:this={dialog}
  class="app-dialog"
  aria-labelledby={`${kind}-order-heading`}
  onclose={() => {
    order = undefined;
    original = "";
  }}
  {@attach fromAction(dismissibleDialog, () => () => !saving)}>
  <header class="dialog-heading">
    <h2 id={`${kind}-order-heading`}>{heading}</h2>
    <button
      type="button"
      class="button icon-only"
      aria-label="Close"
      disabled={saving}
      onclick={() => dialog.close()}>
      <Icon name="close" size={17} />
    </button>
  </header>
  {#if loading}
    <p role="status">Loading {kind}…</p>
  {:else if order}
    <p>
      Drag the handles or use the arrows.
      {kind === "pins"
        ? "This order applies across all collections."
        : "Nested collections stay with their parent."}
    </p>
    <ol
      bind:this={list}
      aria-label={kind === "pins" ? "Pinned bookmarks" : "Collections"}
      inert={saving}
      {@attach (node) => reorderDrag(node, move)}>
      {#each order.items as item, i (item.id)}
        <li>
          <span data-grip aria-hidden="true"><Icon name="grip" size={20} /></span>
          <div title={item.title}>
            <strong>{item.title}</strong>{#if item.domain}
              <small>{item.domain}</small>
            {/if}
          </div>
          <button
            type="button"
            class="button icon-only"
            aria-label={`Move ${item.title} up`}
            aria-disabled={i === 0}
            onclick={() => move(i, i - 1)}>
            <Icon name="arrow-up" size={16} />
          </button>
          <button
            type="button"
            class="button icon-only"
            aria-label={`Move ${item.title} down`}
            aria-disabled={i === order.items.length - 1}
            onclick={() => move(i, i + 1)}>
            <Icon name="arrow-down" size={16} />
          </button>
        </li>
      {/each}
    </ol>
    <span class="visually-hidden" role="status">{announcement}</span>
    <form
      method="POST"
      class="dialog-actions"
      action={actionUrl("reorder")}
      {@attach enhance(save)}>
      <input name="kind" type="hidden" value={kind}>
      <input name="parent" type="hidden" value={parent}>
      <input name="revision" type="hidden" value={order.revision}>
      <input name="ids" type="hidden" value={ids}>
      <button type="button" class="button quiet" disabled={saving} onclick={() => dialog.close()}>
        Cancel
      </button>
      <button type="submit" class="button primary" disabled={saving || ids === original}>
        {saving ? "Saving…" : "Save order"}
      </button>
    </form>
  {/if}
  {#if error}
    <p role="alert">{error}</p>
  {/if}
</dialog>

<style>
.reorder {
  display: flex;
  align-items: center;
  gap: 4px;
}
p {
  font-size: 14px;
  color: var(--muted);
  margin: 8px 0;
}
p[role="alert"] {
  color: var(--error);
}
ol {
  list-style: none;
  margin: 12px 0 16px;
  padding: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  max-height: min(54dvh, 480px);
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
}
li {
  position: relative;
  display: flex;
  align-items: center;
  height: 58px;
  padding-right: 6px;
  border-bottom: 1px solid var(--line);
  background: var(--surface);
}
li:global(.dragging) {
  z-index: 1;
  background: var(--nav-active);
  box-shadow: 0 4px 14px var(--shadow);
}
li div {
  flex: 1;
  min-width: 0;
}
strong,
small {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
strong {
  font-size: 14px;
}
small {
  color: var(--muted);
  margin-top: 2px;
  font-size: 12px;
}
li button {
  width: 40px;
  min-height: 40px;
  background: transparent;
  border: none;
}
li button[aria-disabled="true"] {
  opacity: 0.35;
  cursor: default;
}
[data-grip] {
  width: 42px;
  height: 100%;
  display: grid;
  place-items: center;
  color: var(--muted);
  cursor: grab;
  touch-action: none;
  user-select: none;
  -webkit-touch-callout: none;
}
@media (max-width: 700px) {
  .reorder span {
    display: none;
  }
  .reorder {
    width: 36px;
    min-height: 40px;
    padding: 0;
    justify-content: center;
  }
}
</style>
