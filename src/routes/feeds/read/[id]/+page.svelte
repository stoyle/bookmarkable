<script lang="ts">
import { enhance } from "$app/forms";
import { untrack } from "svelte";
import { invalidate } from "$app/navigation";
import Icon from "#lib/Icon.svelte";
import ReaderAssetsPicker from "#lib/ReaderAssetsPicker.svelte";
import { shortcutKey } from "#lib/shortcuts.ts";
import { readerUrl } from "#lib/library-url.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let article = $state<
  {
    html?: string;
    title?: string;
    byline?: string | null;
    error?: string;
    notice?: string;
  }
>();
let retry = $state(0);
let itemId = $derived(data.item.id);
let mode = $derived(data.assetMode);
let backLink: HTMLAnchorElement;
let openedItem = $state<string>();
let resume = $derived(data.resume);
let actionContext = $derived(data.context ? `&${data.context.slice(1)}` : "");
const date = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

function itemUrl(id: string) {
  return `/feeds/read/${id}${data.context}`;
}

function backOnEscape(event: KeyboardEvent) {
  const editing = event.target instanceof HTMLElement &&
    (event.target.isContentEditable ||
      Boolean(event.target.closest("input, textarea, select")));
  if (
    shortcutKey(
      event,
      editing,
      Boolean(document.querySelector("dialog[open]")),
    ) !== "Escape"
  ) return;
  event.preventDefault();
  backLink.click();
}

$effect(() => {
  const id = itemId;
  const assets = mode;
  retry;
  const continuing = resume || untrack(() => openedItem === id);
  if (continuing) openedItem = id;
  const query = new URLSearchParams({ assets, open: continuing ? "0" : "1" });
  const controller = new AbortController();
  article = undefined;
  void (async () => {
    try {
      const response = await fetch(`/feeds/read/${id}/document?${query}`, {
        method: "POST",
        signal: controller.signal,
      });
      const result = await response.json();
      controller.signal.throwIfAborted();
      article = result;
      if (result.read) {
        openedItem = id;
        void invalidate("app:feeds");
      }
    } catch {
      if (!controller.signal.aborted) {
        article = { error: "Reader couldn’t load this article." };
      }
    }
  })();
  return () => controller.abort();
});
</script>

<svelte:window onkeydown={backOnEscape} />

<svelte:head>
  <title>{article?.title || data.item.title} · Bookmarkable</title>
</svelte:head>

<nav class="reader-bar feed-reader-nav" aria-label="Feed reader navigation">
  <a class="reader-back" href={data.back} bind:this={backLink}
    data-sveltekit-reload aria-keyshortcuts="Escape">
    <Icon name="arrow-left" size={18} /> Back to Feeds
  </a>
  <div class="reader-actions">
    <ReaderAssetsPicker action={`?/readerAssets${actionContext}${openedItem === itemId ? "&resume=1" : ""}`} {mode}
      filtering={data.trackerFiltering} />
    {#if data.item.previous_id}
      <a class="button icon-only" href={itemUrl(data.item.previous_id)} title="Previous" aria-label="Previous">
        <span class="reader-chevron previous" aria-hidden="true"></span>
      </a>
    {/if}
    {#if data.item.next_id}
      <a class="button icon-only" href={itemUrl(data.item.next_id)} title="Next unread" aria-label="Next unread">
        <span class="reader-chevron" aria-hidden="true"></span>
      </a>
    {/if}
  </div>
</nav>

<main class="reader">
  <header class="reader-heading">
    <p class="bookmark-meta">
      <span>{data.item.feed_title || new URL(data.item.feed_url).hostname}</span>
      <span aria-hidden="true">·</span>
      <time datetime={data.item.displayed_at.toISOString()}>{date.format(data.item.displayed_at)}</time>
    </p>
    <h1>{article?.title || data.item.title}</h1>
    {#if article?.byline}<p>{article.byline}</p>{/if}
    <div class="utility-nav feed-reader-actions">
      <a class="button quiet" href={data.item.url} target="_blank" rel="noreferrer">
        <Icon name="external" size={14} /> Open original
      </a>
      {#if data.item.bookmark_id}
        <a class="button quiet" href={readerUrl(data.item.bookmark_id, "/")} data-sveltekit-reload>
          {data.item.bookmark_trashed_at ? "In Trash" : data.item.bookmark_archived_at ? "Archived" : data.item.bookmark_read_at ? "In Library" : "In Read later"}
        </a>
      {:else}
        <form method="POST" action={`?/save${actionContext}`} use:enhance>
          <input type="hidden" name="item" value={data.item.id}>
          <button class="button quiet" name="destination" value="queue">Save to Read later</button>
          <button class="button quiet" name="destination" value="library">Add to Library</button>
        </form>
      {/if}
      <form method="POST" action={`?/mark${actionContext}`} use:enhance>
        <input type="hidden" name="item" value={data.item.id}>
        <button class="button quiet" name="state" value={data.item.read_at ? "unread" : "read"} disabled={!article}>
          {data.item.read_at ? "Mark unread" : "Mark read"}
        </button>
      </form>
    </div>
    {#if form?.error}<p class="status failure" role="alert">{form.error}</p>
    {:else if form?.message}<p class="status" role="status">{form.message}</p>{/if}
  </header>

  {#if article?.notice}<p class="status" role="status">{article.notice}</p>{/if}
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
  flex-wrap: wrap;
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
