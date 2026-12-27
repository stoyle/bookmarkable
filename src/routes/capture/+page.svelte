<script lang="ts">
import { goto } from "$app/navigation";
import { onMount } from "svelte";
import { captureFragment } from "#lib/capture-link.ts";
import ChoicePicker from "#lib/ChoicePicker.svelte";
import TagInput from "#lib/TagInput.svelte";
import { captureEditInput, type captureInput } from "#lib/bookmark-input.ts";
import type { z } from "zod";

type Capture = z.output<typeof captureInput>;
let input = $state<Capture>();
let status = $state("Preparing link…");
let link = $state("");
let sameTab = $state(false);
let saving = $state(false);
let failed = $state(false);
let originalFragment = "";
let editor = $state<{
  id: string;
  title: string;
  tags: string;
  readLater: boolean;
  suggestedTags: string[];
  choices: { label: string; value: string }[];
  collection: string;
}>();
let collection = $state("");
let title = $state("");
let tags = $state("");
let readLater = $state(true);
let editError = $state("");
const changes = $derived({
  id: editor?.id,
  collection: collection !== editor?.collection ? collection : undefined,
  title: title !== editor?.title ? title : undefined,
  tags: tags !== editor?.tags ? tags : undefined,
  readLater: readLater !== editor?.readLater ? readLater : undefined,
});
const changed = $derived(
  changes.collection !== undefined ||
    changes.title !== undefined ||
    changes.tags !== undefined ||
    changes.readLater !== undefined,
);

function leaveCapture() {
  if (sameTab) history.back();
  else window.close();
}

async function prepare() {
  originalFragment = location.hash;
  const capture = captureFragment(location.hash);
  sameTab = capture.sameTab;
  if (location.hash) {
    await goto(location.pathname, { shallow: true, replace: true });
  }
  if (!capture.input.success) {
    status = capture.input.error.issues[0].message;
    failed = true;
    return;
  }
  input = capture.input.data;
  await save();
}

async function save() {
  if (!input || saving || link) return;
  saving = true;
  failed = false;
  status = "Saving…";
  try {
    const response = await fetch("/capture", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(input),
    });
    const result = await response.json();
    if (response.status === 401) {
      location.replace("/login?next=%2Fcapture" + originalFragment);
      return;
    }
    if (!response.ok) {
      throw new Error(result.error || "Could not save this page.");
    }
    status = result.message;
    link = `/read/${result.id}`;
    if (result.editor) {
      editor = { id: result.id, ...result.editor };
      collection = result.editor.collection;
      title = result.editor.title;
      tags = result.editor.tags;
      readLater = result.editor.readLater;
    } else if (!result.trashed && (sameTab || input.via === "iphone")) {
      leaveCapture();
    }
  } catch (error) {
    status = error instanceof Error ? error.message : "Could not save this page.";
    failed = true;
  } finally {
    saving = false;
  }
}

async function saveChanges(event: SubmitEvent) {
  event.preventDefault();
  if (saving || !editor) return;
  if (!changed) {
    leaveCapture();
    return;
  }
  const edit = captureEditInput.safeParse(changes);
  if (!edit.success) {
    editError = edit.error.issues[0].message;
    return;
  }
  editError = "";
  saving = true;
  try {
    const response = await fetch("/capture", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(changes),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not save changes.");
    status = result.message;
    editor = undefined;
    leaveCapture();
  } catch (error) {
    editError = error instanceof Error ? error.message : "Could not save changes.";
  } finally {
    saving = false;
  }
}

onMount(() => {
  void prepare();
});
</script>

<svelte:head>
  <title>Save · Bookmarkable</title>
</svelte:head>

<main class="capture-shell">
  <div class={["capture-card", { editing: editor }]}>
    <p class="wordmark">Bookmarkable</p>
    <h1 aria-live="polite">{status}</h1>
    {#if editor}
      <form class="save-form" onsubmit={saveChanges}>
        <label for="capture-title">Title</label>
        <div class="input-group">
          <input
            id="capture-title"
            type="text"
            bind:value={title}
            maxlength="500"
            placeholder="Use original title"
            readonly={saving}>
        </div>
        {#if editor.choices.length > 1}
          <span class="bookmark-meta">Collection</span>
          <ChoicePicker
            inline
            name="collection"
            label="Collection"
            options={editor.choices}
            bind:value={collection}
            disabled={saving}
            searchPlaceholder={editor.choices.length > 8 ? "Find collection" : undefined}
            pageSize={30} />
        {/if}
        <label for="capture-tags">Tags</label>
        <TagInput
          id="capture-tags"
          tags={editor.suggestedTags}
          bind:value={tags}
          placeholder="Separate tags with commas"
          readonly={saving}
          inline />
        <label class="read-later-option">
          <input type="checkbox" bind:checked={readLater} disabled={saving}>
          Add to Read later
        </label>
        {#if editError}
          <p class="status failure" role="alert">{editError}</p>
        {/if}
        <footer class="dialog-actions">
          <a href={link}>View bookmark</a>
          {#if changed}
            <button type="button" class="button quiet" disabled={saving} onclick={leaveCapture}>
              Cancel
            </button>
          {/if}
          <button type="submit" class="button primary" disabled={saving}>
            {saving ? "Saving…" : changed ? "Save changes" : sameTab ? "Back to page" : "Done"}
          </button>
        </footer>
      </form>
    {:else}
      {#if input && failed}
        <p class="capture-url">{input.url}</p>
      {/if}
      <div class="capture-links">
        {#if input && failed}
          <button type="button" class="button primary" onclick={save}>Try again</button>
        {/if}
        {#if link}
          <a href={link}>View bookmark</a>
        {/if}
        {#if link || failed}
          <button type="button" class="button quiet" onclick={leaveCapture}>
            {sameTab ? "Back to page" : "Close"}
          </button>
        {/if}
        {#if failed}
          <a href="/library">Open library</a>
        {/if}
      </div>
    {/if}
    <noscript>Enable JavaScript to save this link, or paste it into the library.</noscript>
  </div>
</main>

<style>
.editing {
  min-width: 0;
}
.editing h1 {
  font-size: 30px;
  margin: 6px 0 16px;
}
.dialog-actions {
  flex-wrap: wrap;
  margin-top: 4px;
}
.dialog-actions a {
  margin-right: auto;
  font-size: 14px;
}
@media (max-height: 320px) {
  .capture-shell {
    padding: 6px 16px;
  }
  .editing .wordmark {
    display: none;
  }
  .editing h1 {
    font-size: 22px;
    margin: 0 0 6px;
  }
  .save-form {
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 6px 12px;
  }
  .read-later-option,
  .dialog-actions,
  .status {
    grid-column: 1 / -1;
  }
}
</style>
