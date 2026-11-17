<script lang="ts">
import { enhance } from "$app/forms";
import { invalidate } from "$app/navigation";
import Icon from "#lib/Icon.svelte";
import { libraryUrl } from "#lib/library-url.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let bookmark = $derived(data.bookmark);
let originalView = $derived(bookmark.has_original && !data.cleanView);
let viewParams = $derived(
  new URLSearchParams({
    from: data.back,
    ...(data.cleanView ? { style: "reader" } : {}),
  }),
);
let toggleParams = $derived(
  new URLSearchParams({
    from: data.back,
    ...(originalView ? { style: "reader" } : {}),
  }),
);
let working = $derived(
  bookmark.capture_state === "pending" || bookmark.capture_state === "fetching",
);
let action = $derived(bookmark.read_at ? "Mark unread" : "Mark read");
let tagOverride = $state<{ id: string; value: string } | undefined>();
let tagDraft = $derived(
  tagOverride?.id === bookmark.id
    ? tagOverride.value
    : form && "tags" in form
    ? form.tags ?? bookmark.tags.join(", ")
    : bookmark.tags.join(", "),
);
let newTag = $state("");
let detailsOpen = $state(false);

$effect(() => {
  if (form?.error) detailsOpen = true;
});

$effect(() => {
  if (!working) return;
  const timer = window.setInterval(() => void invalidate("app:reader"), 2000);
  return () => window.clearInterval(timer);
});

function appendTag() {
  const tag = newTag.trim();
  if (!tag) return;
  const tags = tagDraft.split(",").map((value) => value.trim().toLowerCase());
  if (!tags.includes(tag.toLowerCase())) {
    tagOverride = {
      id: bookmark.id,
      value: tagDraft ? `${tagDraft}, ${tag}` : tag,
    };
  }
  newTag = "";
}
</script>

<svelte:head>
  <title>{bookmark.title} · Bookmarkable</title>
</svelte:head>

<a class="skip-link" href="#article">Skip to article</a>
<div class="reading-layout" class:original-view={originalView}>
<div class="reader-bar">
  <a class="reader-back" href={data.back}>
    <Icon name="arrow-left" size={18} />
    <span>{data.back.includes("view=queue") ? "Read later" : "Library"}</span>
  </a>
  <div class="reader-actions">
    {#if bookmark.has_original}
      <a class="button quiet" href={`?${toggleParams}`} onclick={() => detailsOpen = false}>
        {originalView ? "Reader view" : "Original layout"}
      </a>
    {/if}
    <a class="button quiet original" href={bookmark.url} target="_blank" aria-label="Open original"
      rel="noreferrer">
      <Icon name="external" size={16} /> <span>Open original</span>
    </a>
    <form
      method="POST"
      action={`?/state&${viewParams}`}
      use:enhance
    >
      <input type="hidden" name="state"
        value={bookmark.read_at ? "unread" : "read"}>
      <button
        class="button primary"><Icon name={bookmark.read_at ? "clock" : "check"} size={16} /> {action}</button>
    </form>
    {#if originalView}
      {@render bookmarkDetails()}
    {/if}
  </div>
</div>

{#if originalView}
  <main class="original-page" id="article">
    <h1 class="visually-hidden">{bookmark.title}</h1>
    {#if form?.message}<p class="visually-hidden" role="status">{form.message}</p>{/if}
    <iframe
      title={`Original layout of ${bookmark.title}`}
      src={`/read/${bookmark.id}/original`}
      sandbox="allow-popups allow-popups-to-escape-sandbox"
      referrerpolicy="no-referrer"
    ></iframe>
  </main>
{:else}
<main class="reader" id="article">
  {#if form?.message}<p class="visually-hidden" role="status">{form.message}</p>{/if}
  <header class="reader-heading">
    <p class="bookmark-meta">
      <span>{bookmark.domain}</span>
      {#if bookmark.byline}<span aria-hidden="true">·</span><span>{bookmark.byline}</span>{/if}
    </p>
    <h1>{bookmark.title}</h1>
    {#if bookmark.tags.length}
      <ul class="tags reader-tags" aria-label="Tags">
        {#each bookmark.tags as tag (tag)}
          <li><a href={libraryUrl({ tag })}>{tag}</a></li>
        {/each}
      </ul>
    {/if}
  </header>

  {#if bookmark.article_html}
    <article class="article-body" aria-label={bookmark.title}>
      <!-- Article HTML is sanitized by the server before storage. -->
      {@html bookmark.article_html}
    </article>
  {:else}
    <div class="reader-status" role="status">
      <Icon name={working ? "clock" : "link"} size={22} />
      {#if working}
        <p>Preparing the article…</p>
      {:else}
        <p>A readable copy is unavailable. <a href={bookmark.url} target="_blank" rel="noreferrer">Open the original</a>.</p>
      {/if}
    </div>
  {/if}

  {#if !bookmark.has_original && !working}
    <form class="capture-original" method="POST" action={`?/capture&${viewParams}`} use:enhance>
      <button class="button quiet">Capture original layout</button>
    </form>
  {:else if working && bookmark.article_html}
    <p class="status" role="status">Preparing the original layout…</p>
  {/if}

  {@render bookmarkDetails()}
</main>
{/if}
</div>

{#snippet bookmarkDetails()}
  <details class="bookmark-details" bind:open={detailsOpen}>
  <summary class:button={originalView} class:quiet={originalView}
    title={originalView ? "Tags and notes" : undefined}>
      {#if originalView}<Icon name="bookmark" size={15} />{/if}
      <span>Tags and notes</span>
    </summary>
  <form method="POST" action={`?/details&${viewParams}`}
    use:enhance={() => async ({ result, update }) => {
        await update({ reset: false });
        if (result.type === "success") tagOverride = undefined;
      }}
  >
      {#if form?.error}
        <p class="status failure" role="alert">{form.error}</p>
      {/if}
      <label for="tags">Tags <span>Separate tags with commas</span></label>
      <input id="tags" name="tags" value={tagDraft}
        oninput={(event) => tagOverride = { id: bookmark.id, value: event.currentTarget.value }}
        maxlength="800">
      {#if data.suggestedTags.length}
        <div class="tag-suggest">
          <label class="visually-hidden" for="existing-tag">Find an existing tag</label>
          <input
            id="existing-tag"
            list="existing-tags"
            bind:value={newTag}
            maxlength="40"
            placeholder="Find an existing tag"
            onkeydown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                appendTag();
              }
            }}
          >
          <datalist id="existing-tags">
            {#each data.suggestedTags as tag (tag)}<option value={tag}></option>{/each}
          </datalist>
          <button type="button" class="button quiet" onclick={appendTag}>Add tag</button>
        </div>
      {/if}
      <label for="notes">Notes</label>
      <textarea
        id="notes"
        name="notes"
        rows="4"
        maxlength="8000"
        value={form && "notes" in form ? form.notes : bookmark.notes}
      ></textarea>
      <button class="button primary">Save details</button>
    </form>
</details>
{/snippet}
