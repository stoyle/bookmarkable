<script lang="ts">
import { enhance } from "$app/forms";
import ChoicePicker from "#lib/ChoicePicker.svelte";
import SharedBookmark from "#lib/SharedBookmark.svelte";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let copyNotice = $state<{ id: string; message: string }>();
const shareDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const shareOptions = [
  { value: "private", label: "Keep private" },
  { value: "quote", label: "Share quote" },
  { value: "quote-note", label: "Share quote and note" },
] as const;

async function copyShare(id: string) {
  try {
    await navigator.clipboard.writeText(
      new URL(`/share/${id}`, data.origin).href,
    );
    copyNotice = { id, message: "Link copied." };
  } catch {
    copyNotice = { id, message: "Open the share link to copy its address." };
  }
}
</script>

<svelte:head>
  <title>Share passages · Bookmarkable</title>
</svelte:head>

<main class="reader account-page">
  <header class="reader-heading">
    <p><a href={data.back}>Back to article</a></p>
    <h1>Share passages</h1>
    <p>{data.title}</p>
  </header>

  {#if form?.error}<p role="alert">{form.error}</p>{/if}
  {#if form?.message}<p role="status">{form.message}</p>{/if}
  {#if form?.draft}
    <section class="account-section share-preview" aria-label="Share preview">
      <h2>Preview</h2>
      <p>Anyone with the link can open and forward this page.</p>
      <SharedBookmark share={form.draft} />
      <form method="POST" action={`?/publish&${data.query}`} use:enhance>
        <button class="button primary" name="draft" value={form.draft.id}>Create share link</button>
      </form>
    </section>
  {/if}

  <section class="account-section">
    <h2>Choose what to share</h2>
    <p>The source link is included. Choose which quotes and notes to add.</p>
    <form method="POST" action={`?/preview&${data.query}`} use:enhance={() => ({ update }) => update({ reset: false })}>
      {#if data.highlights.length}
        <ul class="account-list share-choices">
          {#each data.highlights as passage, index (passage.id)}
            <li>
              <div>
                <blockquote>{passage.quote}</blockquote>
                {#if passage.note}<p class="passage-note">{passage.note}</p>{/if}
              </div>
              <div class="share-choice">
                <ChoicePicker name={`passage-${passage.id}`} label={`Sharing for passage ${index + 1}`}
                  options={passage.note ? shareOptions : shareOptions.slice(0, 2)}
                  value={form?.choices?.[passage.id] ?? "private"} />
              </div>
            </li>
          {/each}
        </ul>
      {/if}
      <button class="button quiet">Preview share</button>
    </form>
  </section>

  {#if data.shares.length}
    <section class="account-section">
      <h2>Active share links</h2>
      <ul class="account-list share-links">
        {#each data.shares as share (share.id)}
          <li>
            <div>
              <a href={`/share/${share.id}`} target="_blank" rel="noreferrer">View share</a>
              <br>
              <small>{shareDate.format(share.published_at)} · {share.count} {share.count === 1 ? "passage" : "passages"}</small>
              {#if copyNotice?.id === share.id}<p role="status">{copyNotice.message}</p>{/if}
            </div>
            <div class="share-actions">
              <button class="button quiet" type="button" onclick={() => copyShare(share.id)}>Copy link</button>
              <form method="POST" action={`?/revoke&${data.query}`} use:enhance>
                <button class="button quiet" name="share" value={share.id}>Revoke</button>
              </form>
            </div>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
</main>

<style>
.share-preview {
  display: grid;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
}
.share-preview > :is(h2, p),
.share-choices :is(blockquote, p) {
  margin: 0;
}
.share-choices li {
  align-items: flex-start;
  overflow-wrap: anywhere;
}
.share-choice {
  flex-shrink: 0;
}
.share-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
@media (max-width: 550px) {
  :is(.share-choices, .share-links) li {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
