<script lang="ts">
import { enhance } from "$app/forms";
import { invalidate } from "$app/navigation";
import Icon from "#lib/Icon.svelte";
import { readerUrl } from "#lib/library-url.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let article = $state<
  { html?: string; title?: string; byline?: string | null; error?: string }
>();
let retry = $state(0);
let itemId = $derived(data.item.id);
let back = $derived(`/feeds${data.context}`);
const date = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

function itemUrl(id: string) {
  return `/feeds/read/${id}${data.context}`;
}

$effect(() => {
  const id = itemId;
  retry;
  const controller = new AbortController();
  article = undefined;
  void (async () => {
    try {
      const response = await fetch(`/feeds/read/${id}/document`, {
        method: "POST",
        signal: controller.signal,
      });
      const result = await response.json();
      controller.signal.throwIfAborted();
      article = result;
      if (result.read) void invalidate("app:feeds");
    } catch {
      if (!controller.signal.aborted) {
        article = { error: "Reader couldn’t load this article." };
      }
    }
  })();
  return () => controller.abort();
});
</script>

<svelte:head>
  <title>{article?.title || data.item.title} · Bookmarkable</title>
</svelte:head>

<main class="reader">
  <nav class="utility-nav feed-reader-nav" aria-label="Feed reader navigation">
    <a class="button quiet" href={back}><Icon name="arrow-left" size={16} /> Back to Feeds</a>
    {#if data.item.previous_id}
      <a class="button quiet" href={itemUrl(data.item.previous_id)}>Previous</a>
    {/if}
    {#if data.item.next_id}
      <a class="button quiet" href={itemUrl(data.item.next_id)}>Next unread</a>
    {/if}
    <a class="button quiet" href={data.item.url} target="_blank" rel="noreferrer">Open original <Icon name="external" size={14} /></a>
  </nav>

  <header class="reader-heading">
    <p class="bookmark-meta">
      <a href={`/feeds?feed=${data.item.feed_id}`}>{data.item.feed_title || new URL(data.item.feed_url).hostname}</a>
      <span aria-hidden="true">·</span>
      <time datetime={data.item.displayed_at.toISOString()}>{date.format(data.item.displayed_at)}</time>
    </p>
    <h1>{article?.title || data.item.title}</h1>
    {#if article?.byline}<p>{article.byline}</p>{/if}
    <div class="utility-nav feed-reader-actions">
      {#if data.item.bookmark_id}
        <a class="button quiet" href={readerUrl(data.item.bookmark_id, "/")}>
          {data.item.bookmark_trashed_at ? "In Trash" : data.item.bookmark_archived_at ? "Archived" : data.item.bookmark_read_at ? "In Library" : "In Read later"}
        </a>
      {:else}
        <form method="POST" action={`?/save${data.context ? `&${data.context.slice(1)}` : ""}`} use:enhance>
          <input type="hidden" name="item" value={data.item.id}>
          <button class="button quiet" name="destination" value="queue">Save to Read later</button>
          <button class="button quiet" name="destination" value="library">Add to Library</button>
        </form>
      {/if}
      <form method="POST" action={`?/mark${data.context ? `&${data.context.slice(1)}` : ""}`} use:enhance>
        <input type="hidden" name="item" value={data.item.id}>
        <button class="button quiet" name="state" value={data.item.read_at ? "unread" : "read"} disabled={!article}>
          {data.item.read_at ? "Mark unread" : "Mark read"}
        </button>
      </form>
    </div>
    {#if form?.error}<p class="status failure" role="alert">{form.error}</p>
    {:else if form?.message}<p class="status" role="status">{form.message}</p>{/if}
  </header>

  {#if article?.html}
    <article class="article-body">{@html article.html}</article>
  {:else if article?.error}
    <p class="status" role="status">{article.error}</p>
    {#if data.item.summary}<p class="article-body">{data.item.summary}</p>{/if}
    <button type="button" class="button quiet" onclick={() => retry++}>Retry</button>
  {:else}
    <p class="status" role="status">Loading article…</p>
    <noscript><p>Open the original article to read it.</p></noscript>
  {/if}
</main>

<style>
.feed-reader-nav {
  margin-bottom: 24px;
}
.feed-reader-actions {
  margin-top: 16px;
}
.feed-reader-actions form {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
</style>
