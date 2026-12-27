<script lang="ts">
import { hideBrokenImage } from "#lib/image-error.ts";
import { fromAction } from "svelte/attachments";
import { enhance } from "$app/forms";
import { onDestroy } from "svelte";
import { saveInput } from "./bookmark-input.ts";
import type { LinkPreview } from "./link-preview.ts";
import Icon from "./Icon.svelte";
import PublisherCaptureNotice from "./PublisherCaptureNotice.svelte";
import { publisherCaptureNotice, type PublisherNotice } from "./publisher-capture-notice.ts";
import { dismissibleDialog } from "./popup-dismissal.ts";
import ChoicePicker from "./ChoicePicker.svelte";
import TagInput from "./TagInput.svelte";

let {
  action,
  choices,
  initialCollection,
  existingTags,
}: {
  action: string;
  choices: { value: string; label: string }[];
  initialCollection: string;
  existingTags: readonly string[];
} = $props();
let dialog: HTMLDialogElement;
let input: HTMLInputElement;
let url = $state("");
let tags = $state("");
let collection = $state("");
let readLater = $state(true);
let saving = $state(false);
let keyboard = $state(false);
let loading = $state(false);
let saveError = $state("");
let previewError = $state("");
let restriction = $state<PublisherNotice>();
let preview = $state<LinkPreview>();
let request: AbortController | undefined;

onDestroy(() => request?.abort());

export function open() {
  collection = initialCollection;
  readLater = true;
  dialog.showModal();
}

function fitKeyboard(node: HTMLDialogElement) {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const sync = () => {
    keyboard = Math.abs(viewport.scale - 1) < 0.01 && window.innerHeight - viewport.height > 100;
    node.style.setProperty("--save-viewport-top", `${viewport.offsetTop}px`);
    node.style.setProperty("--save-viewport-height", `${viewport.height}px`);
  };
  sync();
  viewport.addEventListener("resize", sync);
  viewport.addEventListener("scroll", sync);
  return {
    destroy() {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
    },
  };
}

function resetPreview() {
  request?.abort();
  request = undefined;
  loading = false;
  preview = undefined;
  previewError = "";
  restriction = undefined;
}

async function loadPreview() {
  resetPreview();
  saveError = "";
  const parsed = saveInput.safeParse({ url });
  if (!parsed.success) {
    previewError = parsed.error.issues[0].message;
    input.focus();
    return;
  }
  const controller = new AbortController();
  request = controller;
  loading = true;
  try {
    const response = await fetch("/preview", {
      method: "POST",
      body: new URLSearchParams({ url: parsed.data.url }),
      signal: controller.signal,
    });
    const result: {
      preview?: LinkPreview;
      error?: string;
      publisherRestriction?: string;
    } = await response.json();
    if (request !== controller) return;
    preview = result.preview;
    previewError = result.error ?? "";
    restriction = publisherCaptureNotice(result.publisherRestriction);
  } catch {
    if (request === controller) {
      previewError = "A preview is unavailable. You can still save the link.";
    }
  } finally {
    if (request === controller) {
      loading = false;
      request = undefined;
    }
  }
}
</script>

<dialog
  class="app-dialog save-link-dialog"
  bind:this={dialog}
  data-keyboard={keyboard ? "" : undefined}
  aria-labelledby="save-heading"
  {@attach fromAction(fitKeyboard)}
  {@attach fromAction(dismissibleDialog, () => () => !saving)}
  onclose={resetPreview}>
  <header class="dialog-heading">
    <h2 id="save-heading">Save link</h2>
    <button
      class="button icon-only"
      type="button"
      aria-label="Close"
      disabled={saving}
      onclick={() => dialog.close()}>
      <Icon name="close" size={17} />
    </button>
  </header>
  <form
    method="POST"
    {action}
    class="save-form"
    {@attach enhance(({ formData, cancel }) => {
      saveError = "";
      const parsed = saveInput.safeParse(Object.fromEntries(formData));
      if (!parsed.success || saving) {
        if (!parsed.success) {
          saveError = parsed.error.issues[0].message;
          const field = parsed.error.issues[0].path[0] === "tags" ? "#save-tags" : "#save-url";
          dialog.querySelector<HTMLInputElement>(field)?.focus();
        }
        cancel();
        return;
      }
      saving = true;
      return async ({ result, update }) => {
        try {
          if (result.type === "success") {
            url = "";
            tags = "";
            dialog.close();
            await update({ reset: false });
          } else if (result.type === "failure") {
            saveError = String(result.data?.error ?? "Could not save the link. Try again.");
          } else {
            saveError = "Could not save the link. Try again.";
          }
        } finally {
          saving = false;
        }
      };
    })}>
    <label for="save-url">Article URL</label>
    <div class="input-group">
      <Icon name="link" size={17} />
      <!-- svelte-ignore a11y_autofocus -->
      <input
        id="save-url"
        name="url"
        type="url"
        bind:this={input}
        bind:value={url}
        placeholder="https://…"
        maxlength="4096"
        required
        readonly={saving}
        autofocus
        oninput={() => {
          resetPreview();
          saveError = "";
        }}>
    </div>

    <div aria-live="polite">
      {#if loading}
        <p class="status">Getting preview…</p>
      {:else if preview}
        <div class="link-preview">
          {#if preview.thumbnailUrl}
            {#key preview.thumbnailUrl}
              <img
                src={preview.thumbnailUrl}
                width="72"
                height="54"
                alt=""
                referrerpolicy="no-referrer"
                {@attach hideBrokenImage}>
            {/key}
          {/if}
          <div>
            <p class="bookmark-meta">{preview.domain}</p>
            <strong>{preview.title}</strong>
            {#if preview.description}
              <p>{preview.description}</p>
            {/if}
          </div>
        </div>
      {/if}
      {#if restriction}
        <PublisherCaptureNotice notice={restriction} hint="You can still save the link." />
      {:else if previewError}
        <p class="status failure">{previewError}</p>
      {/if}
    </div>
    {#if preview && preview.title !== preview.domain}
      <input type="hidden" name="title" value={preview.title}>
    {/if}
    {#if choices.length > 1}
      <span class="bookmark-meta">Collection</span>
      <ChoicePicker
        inline
        name="collection"
        label="Collection"
        options={choices}
        bind:value={collection}
        disabled={saving}
        searchPlaceholder={choices.length > 8 ? "Find collection" : undefined}
        pageSize={30} />
    {/if}
    <label for="save-tags">Tags <span class="optional">(optional)</span></label>
    <TagInput
      id="save-tags"
      tags={existingTags}
      bind:value={tags}
      placeholder="Separate tags with commas"
      readonly={saving}
      onedit={() => (saveError = "")}
      inline />
    <label class="read-later-option">
      <input
        type="checkbox"
        name="readLater"
        value="yes"
        bind:checked={readLater}
        disabled={saving}>
      Add to Read later
    </label>
    <input type="hidden" name="readLater" value="no">
    {#if saveError}
      <p class="status failure" role="alert">{saveError}</p>
    {/if}
    <footer class="dialog-actions">
      <button
        type="button"
        class="button quiet"
        disabled={loading || saving || !url.trim()}
        onclick={loadPreview}>
        Preview
      </button>
      <button type="submit" class="button primary" disabled={saving}>
        {saving ? "Saving…" : "Save link"}
      </button>
    </footer>
  </form>
</dialog>

<style>
@media (max-width: 700px) {
  .save-link-dialog[data-keyboard] {
    box-sizing: border-box;
    position: fixed;
    inset-block-start: calc(var(--save-viewport-top) + 8px);
    inset-block-end: auto;
    margin-block: 0;
    max-height: calc(var(--save-viewport-height) - 16px);
    overflow: auto;
  }
  .save-link-dialog .dialog-actions {
    position: sticky;
    inset-block-end: 0;
    padding-block: 6px;
    background: var(--paper);
  }
  .save-link-dialog .dialog-actions .button {
    min-height: 44px;
  }
}
</style>
