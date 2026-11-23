<script lang="ts">
import {
  acceptsImportFile,
  bookmarkFileAccept,
  bookmarkFileTypeError,
  importMaxBytes,
  importSizeError,
} from "#lib/import-file.ts";

interface Summary {
  format: string;
  added: number;
  existing: number;
  repeated: number;
  invalid: number;
  shortened: number;
}

interface Preview extends Summary {
  unread: number;
  remaining: number | null;
  sample: { url: string; title: string; tags: string[] }[];
}

let file = $state<File>();
let unread = $state(false);
let preview = $state<Preview>();
let imported = $state<Summary>();
let busy = $state(false);
let error = $state("");

function reset() {
  preview = undefined;
  imported = undefined;
  error = "";
}

function chooseFile(input: HTMLInputElement) {
  reset();
  const selected = input.files?.[0];
  if (!selected) {
    file = undefined;
    return;
  }
  if (!acceptsImportFile(selected.name, bookmarkFileAccept)) {
    error = bookmarkFileTypeError;
  } else if (selected.size > importMaxBytes) {
    error = importSizeError;
  }
  file = error ? undefined : selected;
}

async function run(operation: "preview" | "import") {
  if (!file || busy) return;
  error = "";
  if (operation === "preview") preview = undefined;
  busy = true;
  try {
    const params = new URLSearchParams({
      operation,
      unread: unread ? "1" : "0",
    });
    const response = await fetch(`/import/api?${params}`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: file,
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
      error = result?.error ??
        (response.status === 413
          ? importSizeError
          : "Could not read the import file.");
      return;
    }
    if (operation === "preview") preview = result;
    else {
      imported = result;
      preview = undefined;
    }
  } catch {
    error = "Could not reach Bookmarkable. Try again.";
  } finally {
    busy = false;
  }
}
</script>

<svelte:head>
  <title>Import bookmarks · Bookmarkable</title>
</svelte:head>

<main class="capture-shell import-shell">
  <div class="capture-card import-card">
    <nav class="capture-links" aria-label="Import navigation">
      {#if !imported}<a href="/capture/queue">Capture queue</a>{/if}
    </nav>
    <h1>Import bookmarks</h1>
    <p>Use a Pinboard JSON or XML export, a browser bookmarks HTML file, or a text file with one URL per line.</p>
    <p class="import-hint">Export your bookmarks as HTML from your browser’s bookmark manager. Folder names become tags, including nested folders.</p>
    <p class="import-hint">For Pinboard, choose <strong>Settings → Backup → JSON</strong> for the most complete metadata.</p>

    <form onsubmit={(event) => { event.preventDefault(); void run("preview"); }}>
      <label class="import-file">
        <span>Bookmark file <small>Up to 5 MB</small></span>
        <input type="file" accept={bookmarkFileAccept} required disabled={busy}
          onchange={(event) => chooseFile(event.currentTarget)} />
      </label>
      <label class="import-option">
        <input type="checkbox" bind:checked={unread} disabled={busy} onchange={reset} />
        Add links without a reading status to Read later
      </label>
      <button class="button quiet" disabled={busy || !file}>Preview import</button>
    </form>
    <p role="alert" class="failure" class:visually-hidden={!error}>{error}</p>
    <p role="status" class:visually-hidden={!busy}>{busy ? "Working…" : ""}</p>

    {#if preview}
      <section class="import-preview" aria-labelledby="preview-title">
        <h2 id="preview-title">Import preview</h2>
        <p><strong>{preview.added} {preview.added === 1 ? "bookmark" : "bookmarks"} to add</strong> · {preview.format}</p>
        <p>{preview.unread} will go to Read later. Existing bookmarks are kept as-is.</p>
        {#if preview.remaining !== null}
          <p>{preview.remaining} of 10,000 bookmark slots are free.</p>
          {#if preview.added > preview.remaining}
            <p class="failure">Permanently delete some bookmarks or choose a smaller import file.</p>
          {/if}
        {/if}
        {@render skipped(preview)}
        {#if preview.sample.length}
          <ul class="import-sample" aria-label="Sample of bookmarks to add">
            {#each preview.sample as item (item.url)}
              <li>
                <strong>{item.title}</strong><small>{item.url}</small>
                {#if item.tags.length}<small>Tags: {item.tags.join(", ")}</small>{/if}
              </li>
            {/each}
          </ul>
          <button type="button" class="button primary" disabled={busy || (preview.remaining !== null && preview.added > preview.remaining)} onclick={() => run("import")}>
            Import {preview.added} {preview.added === 1 ? "bookmark" : "bookmarks"}
          </button>
        {/if}
      </section>
    {:else if imported}
      <section class="import-preview" aria-labelledby="import-result">
        <h2 id="import-result" role="status">Imported {imported.added} {imported.added === 1 ? "bookmark" : "bookmarks"}</h2>
        {@render skipped(imported)}
        <div class="capture-links">
          <a href="/?view=library">Open library</a>
        </div>
      </section>
    {/if}
  </div>
</main>

{#snippet skipped(result: Summary)}
  {#if result.existing || result.repeated || result.invalid}
    <ul class="import-skipped">
      {#if result.existing}<li>{result.existing} already saved</li>{/if}
      {#if result.repeated}<li>{result.repeated} repeated in the file</li>{/if}
      {#if result.invalid}<li>{result.invalid} with missing or unsupported URLs</li>{/if}
    </ul>
  {/if}
  {#if result.shortened}
    <p
  class="import-hint">Some titles, notes, or tags exceed Bookmarkable’s limits and were shortened or skipped.</p>
  {/if}
{/snippet}
