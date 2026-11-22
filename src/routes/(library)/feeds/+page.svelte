<script lang="ts">
import { onMount } from "svelte";
import { enhance } from "$app/forms";
import { afterNavigate, goto } from "$app/navigation";
import ChoicePicker from "#lib/ChoicePicker.svelte";
import type { FeedView } from "#lib/feed-view.ts";
import Icon from "#lib/Icon.svelte";
import { opmlFileAccept, opmlFileError } from "#lib/import-file.ts";
import ListThumbnail from "#lib/ListThumbnail.svelte";
import ReaderAssetsPicker from "#lib/ReaderAssetsPicker.svelte";
import ShortcutHelp from "#lib/ShortcutHelp.svelte";
import { focusAdjacent } from "#lib/shortcuts.ts";
import { dismissiblePopup } from "#lib/popup-dismissal.ts";
import { readerUrl } from "#lib/library-url.ts";
import type { PageProps } from "./$types";

let opmlError = $state("");

function checkOpml(input: HTMLInputElement) {
  const file = input.files?.[0];
  opmlError = file ? opmlFileError(file)?.message ?? "" : "";
  input.setCustomValidity(opmlError);
}

let { data, form }: PageProps = $props();
let source = $derived(data.subscriptions.find(({ id }) => id === data.feed));
let sources = $derived(
  new Map(
    data.subscriptions.map((
      feed,
    ) => [feed.id, feed.title || new URL(feed.url).hostname]),
  ),
);
let folderName = $derived(
  data.folder === "unfiled"
    ? "Unfiled"
    : data.folders.find(({ id }) => id === data.folder)?.name,
);
let scopedFeeds = $derived(
  data.subscriptions.filter((feed) =>
    !data.folder || (feed.folder_id ?? "unfiled") === data.folder
  ),
);
let feedOptions = $derived([
  { value: "", label: "All feeds" },
  { value: "folder:unfiled", label: "Unfiled" },
  ...data.folders.map(({ id, name }) => ({
    value: `folder:${id}`,
    label: `Folder: ${name}`,
  })),
  ...data.subscriptions.map((feed) => ({
    value: `feed:${feed.id}`,
    label: `${sources.get(feed.id)} (${feed.unread})`,
  })),
]);
let unreadCount = $derived(
  source?.unread ??
    scopedFeeds.reduce((total, feed) => total + feed.unread, 0),
);
let issues = $derived(scopedFeeds.filter((feed) => feed.refresh_error));
let validating = $state(false);
let items: HTMLUListElement | undefined = $state();
let bulkMenu = $state<HTMLDetailsElement>();
let setup = $state<"add" | "opml" | "closed">();
let panel = $derived(
  setup ??
    (form?.opml
      ? "opml"
      : form?.add || !data.subscriptions.length
      ? "add"
      : "closed"),
);
let browserTimeZone = $state("UTC");
onMount(() => {
  browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
});
let date = $derived(
  new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeZone: data.timeZone,
  }),
);

function parameters(
  view = data.view,
  page = data.page,
  feed = data.feed,
  folder = data.folder,
) {
  const params = new URLSearchParams();
  if (feed) params.set("feed", feed);
  if (folder) params.set("folder", folder);
  if (view !== "all") params.set("view", view);
  if (view === "today") {
    const zone = data.timeZone ?? browserTimeZone;
    if (zone !== "UTC") params.set("tz", zone);
  }
  if (page > 1) params.set("page", String(page));
  return params.toString();
}

function filtersUrl(
  view: FeedView,
  page: number,
  feed = data.feed,
  folder = data.folder,
) {
  const query = parameters(view, page, feed, folder);
  return query ? `/feeds?${query}` : "/feeds";
}

function action(name: string) {
  const params = parameters();
  return `?/${name}${params ? `&${params}` : ""}`;
}

function moveItem(step: 1 | -1) {
  const active = document.activeElement;
  const links = items?.querySelectorAll<HTMLAnchorElement>(".feed-open");
  return Boolean(
    links && (active === document.body ||
      Array.prototype.includes.call(links, active)) &&
      focusAdjacent(links, step, active),
  );
}

const shortcuts = {
  j: () => moveItem(1),
  k: () => moveItem(-1),
  ArrowDown: () => moveItem(1),
  ArrowUp: () => moveItem(-1),
};

const scrollKey = "bookmarkable.feed-return";
afterNavigate(({ from, to }) => {
  if (!to) return;
  const previous = from?.url ?? URL.parse(document.referrer);
  if (
    previous?.origin !== to.url.origin ||
    !previous.pathname.startsWith("/feeds/read/")
  ) return;
  try {
    const saved = JSON.parse(sessionStorage.getItem(scrollKey) ?? "null");
    if (saved?.url === to.url.pathname + to.url.search) {
      sessionStorage.removeItem(scrollKey);
      requestAnimationFrame(() => window.scrollTo(0, saved.top));
    }
  } catch {
    // The feed remains navigable when session storage is unavailable.
  }
});

function rememberPosition(event: MouseEvent) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  try {
    sessionStorage.setItem(
      scrollKey,
      JSON.stringify({
        url: filtersUrl(data.view, data.page),
        top: window.scrollY,
      }),
    );
  } catch {
    // The browser can still use its own history scroll restoration.
  }
}
</script>

<svelte:head>
  <title>Feeds · Bookmarkable</title>
</svelte:head>

<main class="library feed-page">
  <header class="library-title">
    <h1>Feeds</h1>
    <div class="utility-nav">
      <ShortcutHelp actions={shortcuts} feedList />
      <a class="button quiet" href="/feeds/manage">Manage feeds</a>
      <button type="button" class="button quiet" aria-expanded={panel === "add"} aria-controls="feed-subscribe"
        onclick={() => setup = panel === "add" ? "closed" : "add"}><Icon name="plus" size={16} /> Add feed</button>
      <button type="button" class="button quiet" aria-expanded={panel === "opml"} aria-controls="feed-opml"
        onclick={() => { opmlError = ""; setup = panel === "opml" ? "closed" : "opml"; }}><Icon name="upload" size={16} /> Import OPML</button>
      <details class="feed-menu feed-settings" use:dismissiblePopup>
        <summary class="button quiet">Feed settings</summary>
        <form class="feed-menu-panel" method="POST" action={action("unreadBadge")} use:enhance>
          <button class="button quiet" name="badge" value={data.showUnreadBadge ? "off" : "on"}
            aria-pressed={data.showUnreadBadge}>
            <span>Show unread count in sidebar</span>
            {#if data.showUnreadBadge}<Icon name="check" size={16} />{/if}
          </button>
        </form>
      </details>
    </div>
  </header>

  {#if panel === "add"}
    <form id="feed-subscribe" class="feed-subscribe" method="POST" action={action("subscribe")} onsubmit={() => validating = true}>
      <label for="feed-url">Feed or website URL</label>
      <div class="utility-nav">
        <input id="feed-url" name="url" type="text" inputmode="url" autocomplete="url" spellcheck="false" autocapitalize="off" required maxlength="4096" placeholder="https://example.com/feed.xml" value={form?.sourceUrl ?? ""}>
        <button class="button primary">{validating ? "Checking…" : "Follow feed"}</button>
      </div>
    </form>
    {#if form?.choices?.length}
      <p role="status">Choose a feed to follow.</p>
      <ul class="feed-choices">
        {#each form.choices as choice (choice.url)}
          <li>
            <form method="POST" action={action("subscribe")}>
              <input type="hidden" name="url" value={choice.url}>
              <button class="button quiet">{choice.title || choice.url}</button>
              {#if choice.title}<small>{choice.url}</small>{/if}
            </form>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
  {#if panel === "opml"}
    <form id="feed-opml" class="feed-subscribe" method="POST" enctype="multipart/form-data" action={action("importOpml")} onsubmit={() => validating = true}>
      <label for="opml-file">OPML file from another feed reader</label>
      <div class="utility-nav">
        <input id="opml-file" name="file" type="file" accept={opmlFileAccept} required
          aria-invalid={opmlError ? "true" : undefined}
          aria-describedby={opmlError ? "opml-file-hint opml-file-error" : "opml-file-hint"}
          onchange={(event) => checkOpml(event.currentTarget)}>
        <button class="button primary">{validating ? "Checking feeds…" : "Import feeds"}</button>
      </div>
      <small id="opml-file-hint">.opml or .xml, up to 512 KiB</small>
      {#if opmlError}<p class="status failure" id="opml-file-error" role="alert">{opmlError}</p>{/if}
    </form>
  {/if}

  {#if form?.error}<p class="status failure" role="alert">{form.error}</p>
  {:else if form?.message}<p class="status" role="status">{form.message}</p>{/if}

  {#if form?.issues?.length}
    <ul class="feed-choices">
      {#each form.issues as issue (issue.url)}
        <li><strong>{issue.title || issue.url}</strong><br>{issue.error}</li>
      {/each}
    </ul>
  {/if}

  {#if data.subscriptions.length || data.folders.length}
    <div class="feed-controls utility-nav">
      <div class="feed-picker">
        <ChoicePicker name="feed" label="Feed or folder" options={feedOptions} value={data.feed ? `feed:${data.feed}` : data.folder ? `folder:${data.folder}` : ""}
          searchPlaceholder={feedOptions.length > 8 ? "Find a feed or folder" : undefined}
          onchange={(choice) => {
            const [kind, id] = choice.split(":");
            void goto(filtersUrl(data.view, 1, kind === "feed" ? id : null, kind === "folder" ? id : null), { reset: false });
          }} />
      </div>
      <nav aria-label="Feed reading state" class="utility-nav">
        <a class="button quiet" href={filtersUrl("all", 1)} aria-current={data.view === "all" ? "page" : undefined}>All items</a>
        <a class="button quiet" href={filtersUrl("unread", 1)} aria-current={data.view === "unread" ? "page" : undefined}>Unread ({unreadCount})</a>
        <a class="button quiet" href={filtersUrl("today", 1)} aria-current={data.view === "today" ? "page" : undefined}>New today</a>
      </nav>
      {#if unreadCount}
        <details class="feed-menu" bind:this={bulkMenu} use:dismissiblePopup>
          <summary class="button quiet">Mark all read</summary>
          <form class="feed-menu-panel" method="POST" action={action("markAll")}
            use:enhance={() => async ({ result, update }) => {
              await update();
              if (result.type === "success" && bulkMenu?.isConnected) {
                bulkMenu.open = false;
                bulkMenu.querySelector("summary")?.focus();
              }
            }}>
            <p>Mark all unread items{data.view === "today" ? " from today" : ""}
              {source ? ` in ${sources.get(source.id)}` : folderName ? ` in ${folderName}` : " across all feeds"} as read?</p>
            <button class="button primary">Mark all read</button>
          </form>
        </details>
      {/if}
      {#if source}
        <form method="POST" action={action("unsubscribe")}>
          <input type="hidden" name="feed" value={source.id}>
          <button class="button quiet">Unsubscribe</button>
        </form>
      {/if}
      <ReaderAssetsPicker action={action("readerAssets")} mode={data.assetMode} filtering={data.trackerFiltering} />
    </div>

    {#if data.assetMode === "private" && data.items.some((item) => item.thumbnail_key)}
      <p class="feed-empty">Private mode hides feed images.</p>
    {/if}

    {#if source?.refresh_error}
      <p class="status failure" role="status">{source.refresh_error}</p>
    {:else if source && !source.refreshed_at}
      <p class="status" role="status">Waiting for the first refresh…</p>
    {:else if !source && issues.length}
      <p class="status" role="status">{issues.length} {issues.length === 1 ? "feed could" : "feeds could"} not refresh.</p>
    {/if}

    {#if data.items.length}
      <ul class="feed-items" aria-label="Feed items" bind:this={items}>
        {#each data.items as item (item.id)}
          <li class:feed-unread={!item.read_at}>
            <ListThumbnail fallback="rss" src={item.thumbnail_key && data.assetMode !== "private"
              ? `/feeds/thumbnail/${item.id}?v=${item.thumbnail_key}` : undefined} />
            <div class="feed-content">
              <div class="bookmark-meta">
                <span>{sources.get(item.feed_id)}</span>
                <span aria-hidden="true">·</span>
                <time datetime={item.displayed_at.toISOString()}>{date.format(item.displayed_at)}</time>
                {#if !item.read_at}<span class="unread-indicator">Unread</span>{/if}
              </div>
              <h2><a class="feed-open" href={`/feeds/read/${item.id}${parameters() ? `?${parameters()}` : ""}`}
                data-sveltekit-reload onclick={rememberPosition}>{item.title}</a></h2>
              {#if item.summary}<p>{item.summary}</p>{/if}
              <div class="utility-nav feed-actions">
                {#if item.bookmark_id}
                  <a class="button quiet" href={readerUrl(item.bookmark_id, "/")}>
                    {item.bookmark_trashed_at ? "In Trash" : item.bookmark_read_at ? "In Library" : "In Read later"}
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
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="feed-empty">{data.view === "unread" ? "No unread items." : data.view === "today" ? "No new items today." : "No feed items yet."}</p>
    {/if}
    {#if data.page > 1 || data.hasNext}
      <nav class="utility-nav" aria-label="Feed pages">
        {#if data.page > 1}<a class="button quiet" href={filtersUrl(data.view, data.page - 1)}>Previous</a>{/if}
        {#if data.hasNext}<a class="button quiet" href={filtersUrl(data.view, data.page + 1)}>Next</a>{/if}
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
.feed-choices {
  overflow-wrap: anywhere;
}
.feed-choices li + li {
  margin-top: 8px;
}
.feed-choices small {
  display: block;
}
.feed-menu {
  position: relative;
}
.feed-menu > summary {
  cursor: pointer;
  list-style: none;
}
.feed-menu > summary::-webkit-details-marker {
  display: none;
}
.feed-menu-panel {
  position: absolute;
  z-index: 5;
  inset-block-start: calc(100% + 5px);
  inset-inline-end: 0;
  width: min(240px, calc(100vw - 48px));
  margin: 0;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
  box-shadow: 0 5px 16px var(--shadow);
}
@media (max-width: 700px) {
  .feed-menu-panel {
    position: static;
    margin-top: 5px;
  }
}
.feed-menu-panel p {
  margin: 0 0 8px;
  font-size: .9rem;
  overflow-wrap: anywhere;
}
.feed-settings button {
  justify-content: space-between;
  width: 100%;
  text-align: start;
}
.feed-controls {
  margin-block: 18px;
}
.feed-picker {
  max-width: min(68vw, 270px);
  min-width: min(150px, 68vw);
}
.feed-picker :global(.choice-panel) {
  inset-inline: 0 auto;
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
  position: relative;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: clamp(7px, 2vw, 13px);
  padding: 12px 0;
  border-bottom: 1px solid var(--line);
}
.feed-content {
  min-width: 0;
  overflow-wrap: anywhere;
}
.feed-items h2 {
  margin: 3px 0;
  font-size: 1.2rem;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.feed-open {
  color: inherit;
  text-decoration: none;
}
.feed-open:hover {
  text-decoration: underline;
}
.feed-open::after {
  position: absolute;
  inset: 0;
  content: "";
}
.feed-items li:has(.feed-open:focus-visible) {
  outline: 2px solid var(--green);
  outline-offset: 3px;
}
.feed-actions :is(a, button) {
  position: relative;
  z-index: 1;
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
