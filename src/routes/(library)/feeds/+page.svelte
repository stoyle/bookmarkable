<script lang="ts">
import { enhance } from "$app/forms";
import { invalidate } from "$app/navigation";
import Icon from "#lib/Icon.svelte";
import { readerUrl } from "#lib/library-url.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let source = $derived(data.subscriptions.find(({ id }) => id === data.feed));
let sources = $derived(
  new Map(
    data.subscriptions.map((
      feed,
    ) => [feed.id, feed.title || new URL(feed.url).hostname]),
  ),
);
let unreadCount = $derived(
  source?.unread ??
    data.subscriptions.reduce((total, feed) => total + feed.unread, 0),
);
let issues = $derived(data.subscriptions.filter((feed) => feed.refresh_error));
let setup = $state<"add" | "opml" | "closed">();
let panel = $derived(
  setup ??
    (form?.opml
      ? "opml"
      : form?.add || !data.subscriptions.length
      ? "add"
      : "closed"),
);
const date = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

function parameters(unread = data.unread, page = data.page) {
  const params = new URLSearchParams();
  if (data.feed) params.set("feed", data.feed);
  if (unread) params.set("view", "unread");
  if (page > 1) params.set("page", String(page));
  return params.toString();
}

function action(name: string) {
  const params = parameters();
  return `?/${name}${params ? `&${params}` : ""}`;
}

async function markOpened(id: string) {
  const response = await fetch(action("mark"), {
    method: "POST",
    headers: { accept: "application/json" },
    body: new URLSearchParams({ item: id, state: "read" }),
    keepalive: true,
  }).catch(() => null);
  if (response?.ok) void invalidate("app:feeds");
}
</script>

<svelte:head>
  <title>Feeds · Bookmarkable</title>
</svelte:head>

<main class="library feed-page">
  <header class="library-title">
    <h1>Feeds</h1>
    <div class="utility-nav">
      <button type="button" class="button quiet" aria-expanded={panel === "add"} aria-controls="feed-subscribe"
        onclick={() => setup = panel === "add" ? "closed" : "add"}><Icon name="plus" size={16} /> Add feed</button>
      <button type="button" class="button quiet" aria-expanded={panel === "opml"} aria-controls="feed-opml"
        onclick={() => setup = panel === "opml" ? "closed" : "opml"}><Icon name="upload" size={16} /> Import OPML</button>
    </div>
  </header>

  {#if panel === "add"}
    <form id="feed-subscribe" class="feed-subscribe" method="POST" action={action("subscribe")}>
      <label for="feed-url">RSS or Atom feed URL</label>
      <div class="utility-nav">
        <input id="feed-url" name="url" type="url" required maxlength="4096" placeholder="https://example.com/feed.xml">
        <button class="button primary">Follow feed</button>
      </div>
    </form>
  {/if}
  {#if panel === "opml"}
    <form id="feed-opml" class="feed-subscribe" method="POST" enctype="multipart/form-data" action={action("importOpml")}>
      <label for="opml-file">OPML file from another feed reader</label>
      <div class="utility-nav">
        <input id="opml-file" name="file" type="file" accept=".opml,.xml,text/xml,application/xml,text/x-opml" required>
        <button class="button primary">Import feeds</button>
      </div>
    </form>
  {/if}

  {#if form?.error}<p class="status failure" role="alert">{form.error}</p>
  {:else if form?.message}<p class="status" role="status">{form.message}</p>{/if}

  {#if data.subscriptions.length}
    <div class="feed-controls utility-nav">
      <form action="/feeds" class="utility-nav">
        <label class="visually-hidden" for="feed-source">Feed</label>
        <select id="feed-source" name="feed" value={data.feed ?? ""}>
          <option value="">All feeds</option>
          {#each data.subscriptions as feed (feed.id)}
            <option value={feed.id}>{sources.get(feed.id)} ({feed.unread})</option>
          {/each}
        </select>
        {#if data.unread}<input type="hidden" name="view" value="unread">{/if}
        <button class="button quiet">Show</button>
      </form>
      <nav aria-label="Feed reading state" class="utility-nav">
        <a class="button quiet" href={`/feeds?${parameters(false, 1)}`} aria-current={!data.unread ? "page" : undefined}>All items</a>
        <a class="button quiet" href={`/feeds?${parameters(true, 1)}`} aria-current={data.unread ? "page" : undefined}>Unread ({unreadCount})</a>
      </nav>
      {#if source}
        <form method="POST" action={action("unsubscribe")}>
          <input type="hidden" name="feed" value={source.id}>
          <button class="button quiet">Unsubscribe</button>
        </form>
      {/if}
    </div>

    {#if source?.refresh_error}
      <p class="status failure" role="status">{source.refresh_error}</p>
    {:else if source && !source.refreshed_at}
      <p class="status" role="status">Waiting for the first refresh…</p>
    {:else if !source && issues.length}
      <p class="status" role="status">{issues.length} {issues.length === 1 ? "feed could" : "feeds could"} not refresh.</p>
    {/if}

    {#if data.items.length}
      <ul class="feed-items" aria-label="Feed items">
        {#each data.items as item (item.id)}
          <li class:feed-unread={!item.read_at}>
            <div class="bookmark-meta">
              <a href={`/feeds?feed=${item.feed_id}`}>{sources.get(item.feed_id)}</a>
              <span aria-hidden="true">·</span>
              <time datetime={item.displayed_at.toISOString()}>{date.format(item.displayed_at)}</time>
              {#if !item.read_at}<span class="unread-indicator">Unread</span>{/if}
            </div>
            <h2>{item.title}</h2>
            {#if item.summary}<p>{item.summary}</p>{/if}
            <div class="utility-nav feed-actions">
              <a class="button quiet" href={item.url} target="_blank" rel="noreferrer"
                onclick={() => { if (!item.read_at) void markOpened(item.id); }}
                onauxclick={(event) => { if (event.button === 1 && !item.read_at) void markOpened(item.id); }}>
                Read <Icon name="external" size={14} />
              </a>
              {#if item.bookmark_id}
                <a class="button quiet" href={readerUrl(item.bookmark_id, "/")}>
                  {item.bookmark_trashed_at ? "In Trash" : item.bookmark_archived_at ? "Archived" : item.bookmark_read_at ? "In Library" : "In Read later"}
                </a>
              {:else}
                <form method="POST" action={action("save")} use:enhance>
                  <input type="hidden" name="item" value={item.id}>
                  <button class="button quiet" name="destination" value="queue">Save to Read later</button>
                  <button class="button quiet" name="destination" value="library">Add to Library</button>
                </form>
              {/if}
              <form method="POST" action={action("mark")} use:enhance>
                <input type="hidden" name="item" value={item.id}>
                <button class="button quiet" name="state" value={item.read_at ? "unread" : "read"}>
                  {item.read_at ? "Mark unread" : "Mark read"}
                </button>
              </form>
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="feed-empty">{data.unread ? "No unread items." : "No feed items yet."}</p>
    {/if}
    {#if data.page > 1 || data.hasNext}
      <nav class="utility-nav" aria-label="Feed pages">
        {#if data.page > 1}<a class="button quiet" href={`/feeds?${parameters(data.unread, data.page - 1)}`}>Previous</a>{/if}
        {#if data.hasNext}<a class="button quiet" href={`/feeds?${parameters(data.unread, data.page + 1)}`}>Next</a>{/if}
      </nav>
    {/if}
  {:else}
    <p class="feed-empty">Follow a feed to see new items here. Only the articles you choose to save are added to your library.</p>
  {/if}
</main>

<style>
.feed-subscribe {
  display: grid;
  gap: 6px;
  margin-block: 16px;
}
.feed-subscribe input {
  flex: 1 1 240px;
  min-width: 0;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
  color: var(--ink);
}
.feed-controls {
  margin-block: 18px;
}
.feed-controls select {
  max-width: min(48vw, 270px);
}
.feed-controls a[aria-current="page"] {
  background: var(--nav-active);
}
.feed-items {
  margin: 0 0 18px;
  padding: 0;
  list-style: none;
}
.feed-items li {
  padding: 12px 0;
  border-bottom: 1px solid var(--line);
}
.feed-items h2 {
  margin: 3px 0;
  font-size: 1.2rem;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.feed-unread h2 {
  font-weight: 750;
}
.feed-items p,
.feed-empty {
  color: var(--muted);
}
.feed-items p {
  margin: 4px 0;
}
.feed-actions {
  margin-top: 8px;
}
.feed-actions form {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
</style>
