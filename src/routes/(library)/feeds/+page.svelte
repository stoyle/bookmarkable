<script lang="ts">
import { onMount, tick } from "svelte";
import { enhance, type SubmitFunction } from "$app/forms";
import { afterNavigate } from "$app/navigation";
import ChoicePicker from "#lib/ChoicePicker.svelte";
import {
  compactDiscussionCount,
  discussionLabel,
  type FeedDate,
  feedDates,
  type FeedStatus,
  feedStatuses,
  nextFeedFilter,
  setFeedFilters,
} from "#lib/feed-view.ts";
import Icon from "#lib/Icon.svelte";
import { getFeedRefresh } from "#lib/feed-refresh-context.ts";
import { opmlFileAccept, opmlFileError } from "#lib/import-file.ts";
import ListThumbnail from "#lib/ListThumbnail.svelte";
import ListActionFeedback from "#lib/ListActionFeedback.svelte";
import { listAction } from "#lib/list-action.ts";
import ReaderAssetsPicker from "#lib/ReaderAssetsPicker.svelte";
import ShortcutHelp from "#lib/ShortcutHelp.svelte";
import { focusAdjacent } from "#lib/shortcuts.ts";
import { dismissiblePopup } from "#lib/popup-dismissal.ts";
import { readerUrl } from "#lib/library-url.ts";
import { listRowTop, restoreListRow } from "#lib/library-return.ts";
import type { PageProps } from "./$types";

let opmlError = $state("");

function checkOpml(input: HTMLInputElement) {
  const file = input.files?.[0];
  opmlError = file ? opmlFileError(file)?.message ?? "" : "";
  input.setCustomValidity(opmlError);
}

let { data, form }: PageProps = $props();
const itemAction = listAction("item");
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
    label: `${sources.get(feed.id)}${data.hidden ? "" : ` (${feed.unread})`}`,
    iconSrc: feedIcon(feed),
  })),
]);
let topicOptions = $derived([
  { value: "", label: "All topics" },
  ...data.topics.filter(({ count }) => count > 0).map(({ topic, count }) => ({
    value: topic,
    label: `${topic} (${count})`,
  })),
]);
let emptyTopic = $derived(data.topics.find(({ count }) => count === 0)?.topic);
let sourceIcons = $derived(
  new Map(data.subscriptions.map((feed) => [feed.id, feedIcon(feed)])),
);

function feedIcon(feed: { id: string; icon_key: string | null }) {
  return data.assetMode !== "private" && feed.icon_key
    ? `/feeds/icon/${feed.id}?v=${feed.icon_key}`
    : undefined;
}
const statusLabels: Record<FeedStatus, string> = {
  unread: "Unread",
  read: "Read",
  all: "Any status",
};
const dateLabels: Record<FeedDate, string> = {
  any: "Any date",
  today: "New today",
  earlier: "Before today",
};
let filters = $derived({ status: data.status, date: data.date });
let nextStatus = $derived(nextFeedFilter(feedStatuses, data.status));
let nextDate = $derived(nextFeedFilter(feedDates, data.date));
let issues = $derived(
  (source ? [source] : scopedFeeds).filter((feed) => feed.refresh_error),
);
let latestCheck = $derived(scopedFeeds.reduce<Date | null>((latest, feed) => {
  const checked = feed.last_checked_at ?? feed.refreshed_at;
  return checked && (!latest || checked > latest) ? checked : latest;
}, null));
let refreshTime = $derived(
  source ? source.last_checked_at ?? source.refreshed_at : latestCheck,
);
const feedRefresh = getFeedRefresh();
let refreshing = $state(false);
let checking = $derived(refreshing || feedRefresh.checking);
const refreshForm: SubmitFunction = ({ cancel }) => {
  if (refreshing) return cancel();
  refreshing = true;
  return async ({ update }) => {
    try {
      await update();
    } finally {
      refreshing = false;
    }
  };
};
let validating = $state(false);
let items: HTMLUListElement | undefined = $state();
let feedMenu = $state<HTMLDetailsElement>();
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
function closeFeedOptions() {
  if (!feedMenu) return;
  feedMenu.open = false;
  feedMenu.querySelector("summary")?.focus();
}

function toggleSetup(next: "add" | "opml") {
  if (next === "opml") opmlError = "";
  setup = panel === next ? "closed" : next;
  closeFeedOptions();
}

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
  selection = filters,
  page = data.page,
  feed = data.feed,
  folder = data.folder,
  topic = feed && feed === data.feed ? data.topic : null,
  hidden = data.hidden,
) {
  const params = new URLSearchParams();
  if (feed) params.set("feed", feed);
  if (folder) params.set("folder", folder);
  if (topic) params.set("topic", topic);
  if (hidden) params.set("hidden", "1");
  setFeedFilters(params, selection.status, selection.date);
  if (selection.date !== "any") {
    const zone = data.timeZone ?? browserTimeZone;
    if (zone !== "UTC") params.set("tz", zone);
  }
  if (page > 1) params.set("page", String(page));
  return params.toString();
}

function filtersUrl(
  selection: { status: FeedStatus; date: FeedDate },
  page: number,
  feed = data.feed,
  folder = data.folder,
  topic = feed && feed === data.feed ? data.topic : null,
  hidden = data.hidden,
) {
  const query = parameters(selection, page, feed, folder, topic, hidden);
  return query ? `/feeds?${query}` : "/feeds";
}

function action(name: string) {
  const params = parameters();
  return `?/${name}${params ? `&${params}` : ""}`;
}

function feedReaderUrl(id: string) {
  const query = new URLSearchParams(parameters());
  query.set("listAt", String(data.listedAt));
  return `/feeds/read/${id}?${query}`;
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
function feedLinks() {
  return Array.from(
    items?.querySelectorAll<HTMLAnchorElement>(".feed-open") ?? [],
  );
}

afterNavigate(({ from, to }) => {
  if (!to) return;
  const previous = from?.url ?? URL.parse(document.referrer);
  if (
    previous?.origin !== to.url.origin ||
    !previous.pathname.startsWith("/feeds/read/")
  ) return;
  try {
    const saved = JSON.parse(sessionStorage.getItem(scrollKey) ?? "null");
    const path = filtersUrl(filters, data.page);
    if (
      saved?.path === path && Number.isFinite(saved.offset) &&
      Array.isArray(saved.order)
    ) {
      sessionStorage.removeItem(scrollKey);
      void tick().then(() => {
        requestAnimationFrame(() => {
          if (filtersUrl(filters, data.page) === path) {
            restoreListRow(saved, feedLinks());
          }
        });
      });
    }
  } catch {
    // The feed remains navigable when session storage is unavailable.
  }
});

function rememberPosition(
  event: MouseEvent & { currentTarget: HTMLAnchorElement },
) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  try {
    sessionStorage.setItem(
      scrollKey,
      JSON.stringify({
        path: filtersUrl(filters, data.page),
        opened: event.currentTarget.dataset.itemId,
        order: feedLinks().map((link) => link.dataset.itemId ?? ""),
        offset: window.scrollY,
        rowTop: listRowTop(event.currentTarget),
      }),
    );
  } catch {
    // The browser can still use its own history scroll restoration.
  }
}
</script>

<svelte:head>
  <title>{data.hidden ? "Hidden feed items" : "Feeds"} · Bookmarkable</title>
</svelte:head>

<main class="library feed-page">
  <header class="library-title">
    <h1>{data.hidden ? "Hidden feed items" : "Feeds"}</h1>
    <div class="utility-nav feed-title-actions">
      {#if data.hidden}
        <a class="button quiet" href={filtersUrl({ ...filters, status: "unread" }, 1, data.feed, data.folder, data.topic, false)}>Back to Feeds</a>
      {/if}
      <ShortcutHelp actions={shortcuts} feedList />
      <details class="feed-menu" bind:this={feedMenu} use:dismissiblePopup>
        <summary class="button quiet"><Icon name="more" size={16} /> Feed options</summary>
        <div class="feed-menu-panel">
          <button type="button" class="button quiet" aria-expanded={panel === "add"} aria-controls="feed-subscribe"
            onclick={() => toggleSetup("add")}><Icon name="plus" size={16} /> Add feed</button>
          <a class="button quiet" href="/feeds/manage">Manage feeds</a>
          <a class="button quiet" href="/feeds/rules">Manage hide rules</a>
          {#if !data.hidden}
            <a class="button quiet" href={filtersUrl({ ...filters, status: "all" }, 1, data.feed, data.folder, data.topic, true)}>Hidden items</a>
          {/if}
          <button type="button" class="button quiet" aria-expanded={panel === "opml"} aria-controls="feed-opml"
            onclick={() => toggleSetup("opml")}><Icon name="upload" size={16} /> Import OPML</button>
          <form method="POST" action={action("unreadBadge")} use:enhance>
            <button class="button quiet" name="badge" value={data.showUnreadBadge ? "off" : "on"}
              aria-pressed={data.showUnreadBadge}>
              <span>Show unread feed count in navigation</span>
              {#if data.showUnreadBadge}<Icon name="check" size={16} />{/if}
            </button>
          </form>
          {#if data.matchingUnread}
            <details class="feed-bulk" bind:this={bulkMenu} use:dismissiblePopup>
              <summary class="button quiet">Mark all read</summary>
              <form class="feed-confirmation" method="POST" action={action("markAll")}
                use:enhance={() => async ({ result, update }) => {
                  await update();
                  if (result.type === "success" || result.type === "redirect") {
                    if (bulkMenu) bulkMenu.open = false;
                    closeFeedOptions();
                  }
                }}>
                <p>Mark {data.matchingUnread} unread {data.matchingUnread === 1 ? "item" : "items"}{data.date === "today" ? " from today" : data.date === "earlier" ? " from before today" : ""}
                  {source ? ` in ${sources.get(source.id)}` : folderName ? ` in ${folderName}` : " across all feeds"}{data.topic ? ` under ${data.topic}` : ""} as read?</p>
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
        </div>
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

  <ListActionFeedback result={form} />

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
          hrefFor={(choice) => {
            const [kind, id] = choice.split(":");
            return filtersUrl(filters, 1, kind === "feed" ? id : null, kind === "folder" ? id : null);
          }} />
      </div>
      <ReaderAssetsPicker action={action("readerAssets")} mode={data.assetMode} filtering={data.trackerFiltering} />
      <nav aria-label="Feed filters" class="feed-filters">
        <a class="button quiet" class:active={data.status !== "all"}
          href={filtersUrl({ ...filters, status: nextStatus }, 1)}
          aria-label={`Reading status: ${statusLabels[data.status]}, ${data.matchingCount} ${data.matchingCount === 1 ? "item" : "items"}. Change to ${statusLabels[nextStatus]}`}
          title={`Change to ${statusLabels[nextStatus]}`}>
          <span>{statusLabels[data.status]}</span><span class="unread-badge" aria-hidden="true">{data.matchingCount}</span>
          <Icon name="compare" size={14} />
        </a>
        <a class="button quiet" class:active={data.date !== "any"}
          href={filtersUrl({ ...filters, date: nextDate }, 1)}
          aria-label={`Date: ${dateLabels[data.date]}. Change to ${dateLabels[nextDate]}`}
          title={`Change to ${dateLabels[nextDate]}`}>
          <span>{dateLabels[data.date]}</span><Icon name="compare" size={14} />
        </a>
      </nav>
      {#if topicOptions.length > 1 || emptyTopic}
        <div class="topic-picker">
          <ChoicePicker name="topic" label="Topic" options={topicOptions} value={data.topic ?? ""}
            emptySelectionLabel={emptyTopic ? `${emptyTopic} (0)` : undefined}
            searchPlaceholder={topicOptions.length > 8 ? "Find a topic" : undefined}
            hrefFor={(topic) => filtersUrl(filters, 1, data.feed, data.folder, topic || null)} />
        </div>
      {/if}
    </div>

    {#if data.assetMode === "private" && data.items.some((item) => item.thumbnail_key)}
      <p class="feed-empty">Private mode hides feed images.</p>
    {/if}

    {#if scopedFeeds.length}
      <section class="feed-refresh" aria-label="Feed refresh">
        <div class="feed-refresh-summary">
          <p>
            {#if checking}
              <span class="feed-checking" role="status"><span class="loading-spinner" aria-hidden="true"></span> Checking feeds…</span>
            {:else if refreshTime}
              Checked <time datetime={refreshTime.toISOString()}>{feedRefresh.formatDate(refreshTime)}</time>
            {:else}
              Waiting for the first check…
            {/if}
          </p>
          {#if !source?.refresh_error}
            <form method="POST" action={action("refresh")} use:enhance={refreshForm}>
              <button class="button quiet" disabled={checking}>{source ? "Refresh feed" : "Check feeds"}</button>
            </form>
          {/if}
        </div>
        {#if issues.length}
          <ul class="feed-refresh-list">
            {#each issues as feed (feed.id)}
              <li>
                <div><strong>{sources.get(feed.id)}</strong>
                  <small>{feed.refresh_error}</small>
                  {#if feed.refreshed_at}
                    <small>Last successful check <time datetime={feed.refreshed_at.toISOString()}>{feedRefresh.formatDate(feed.refreshed_at)}</time></small>
                  {/if}
                </div>
                <form method="POST" action={action("refresh")} use:enhance={refreshForm}>
                  <button class="button quiet" name="feed" value={feed.id}
                    aria-label={`Retry ${sources.get(feed.id)}`} disabled={checking}>Retry</button>
                </form>
              </li>
            {/each}
          </ul>
        {/if}
        {#if !checking && form?.refreshMessage}<p class="status" role="status">{form.refreshMessage}</p>{/if}
      </section>
    {/if}

    {#if data.items.length}
      <ul class="feed-items" aria-label="Feed items" bind:this={items}>
        {#each data.items as item (item.id)}
          {@const thumbnail = item.thumbnail_key && data.assetMode !== "private"
            ? `/feeds/thumbnail/${item.id}?v=${item.thumbnail_key}` : undefined}
          <li class:feed-unread={!item.read_at}>
            <ListThumbnail fallback="rss" compact={!thumbnail} src={thumbnail ?? sourceIcons.get(item.feed_id)} />
            <div class="feed-content">
              <div class="bookmark-meta">
                <span>{sources.get(item.feed_id)}</span>
                <span aria-hidden="true">·</span>
                <time datetime={item.displayed_at.toISOString()}>{date.format(item.displayed_at)}</time>
                {#if item.byline}<span aria-hidden="true">·</span><span>{item.byline}</span>{/if}
                {#if !item.read_at}<span class="unread-indicator">Unread</span>{/if}
              </div>
              <h2><a class="feed-open" data-item-id={item.id} href={feedReaderUrl(item.id)}
                data-sveltekit-reload onclick={rememberPosition}>{item.title}</a></h2>
              {#if item.summary}<p>{item.summary}</p>{/if}
              {#if data.hidden && item.hidden_by?.length}
                <small class="feed-hide-reason">Hidden by {item.hidden_by.join(", ")}</small>
              {/if}
              <div class="utility-nav feed-actions">
                <a class="button quiet feed-external-link" href={item.url} target="_blank" rel="noreferrer"
                  aria-label={`Open original: ${item.title}`} title="Open original">
                  <Icon name="external" size={17} /><span>Open original</span>
                </a>
                {#if item.discussion_url}
                  <a class="button quiet feed-external-link" href={item.discussion_url} target="_blank" rel="noreferrer"
                    aria-label={`${discussionLabel(item.discussion_count)}: ${item.title}`} title={discussionLabel(item.discussion_count)}>
                    <Icon name="discussion" size={17} /><span>Open discussion</span>
                    {#if item.discussion_count !== null}
                      <small class="feed-discussion-count" aria-hidden="true">{compactDiscussionCount.format(item.discussion_count)}</small>
                    {/if}
                  </a>
                {/if}
                {#if item.bookmark_id}
                  {@const savedLabel = item.bookmark_trashed_at ? "In Trash" : item.bookmark_read_at ? "In Library" : "In Read later"}
                  <a class="button quiet" href={readerUrl(item.bookmark_id, "/")} aria-label={`${savedLabel}: ${item.title}`}>
                    <Icon name={item.bookmark_trashed_at ? "trash" : item.bookmark_read_at ? "bookmark" : "clock"} size={17} />
                    {savedLabel}
                  </a>
                {:else}
                  <form method="POST" action={action("save")} use:enhance={itemAction.submit}>
                    <input type="hidden" name="item" value={item.id}>
                    <button class="button quiet" name="destination" value="queue" aria-label={`Save to Read later: ${item.title}`} title="Save to Read later"
                      disabled={itemAction.pending.has(item.id)}>
                      <Icon name="clock" size={17} /><span>Save to Read later</span>
                    </button>
                    <button class="button quiet" name="destination" value="library" aria-label={`Add to Library: ${item.title}`} title="Add to Library"
                      disabled={itemAction.pending.has(item.id)}>
                      <Icon name="bookmark-plus" size={17} /><span>Add to Library</span>
                    </button>
                  </form>
                {/if}
                <form method="POST" action={action("mark")} use:enhance={itemAction.submit}>
                  <input type="hidden" name="item" value={item.id}>
                  <button class="button quiet" name="state" value={item.read_at ? "unread" : "read"}
                    disabled={itemAction.pending.has(item.id)}
                    aria-label={`${item.read_at ? "Mark unread" : "Mark read"}: ${item.title}`} title={item.read_at ? "Mark unread" : "Mark read"}>
                    <Icon name={item.read_at ? "select" : "check"} size={17} /><span>{item.read_at ? "Mark unread" : "Mark read"}</span>
                  </button>
                </form>
                {#if data.hidden}
                  <form method="POST" action={action("visibility")} use:enhance={itemAction.submit}>
                    <input type="hidden" name="item" value={item.id}>
                    <button class="button quiet" name="visible" value="yes"
                      aria-label={`Show this item: ${item.title}`} disabled={itemAction.pending.has(item.id)}>Show this item</button>
                  </form>
                {:else}
                  <details class="feed-item-menu" use:dismissiblePopup>
                    <summary class="button quiet icon-only" aria-label={`More actions for ${item.title}`}>
                      <Icon name="more" size={16} />
                    </summary>
                    <div class="feed-item-menu-panel">
                      <a class="button quiet" href={`/feeds/rules?new=1&feed=${item.feed_id}&item=${item.id}`}>Create hide rule</a>
                      {#if item.keep_visible}
                        <form method="POST" action={action("visibility")} use:enhance={itemAction.submit}>
                          <input type="hidden" name="item" value={item.id}>
                          <button class="button quiet" name="visible" value="rules">Apply hide rules again</button>
                        </form>
                      {/if}
                    </div>
                  </details>
                {/if}
              </div>
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="feed-empty">
        No {data.hidden ? "hidden " : ""}{data.status === "all" ? "" : `${data.status} `}items{data.date === "today" ? " today" : data.date === "earlier" ? " from before today" : ""}.
      </p>
    {/if}
    {#if data.page > 1 || data.hasNext}
      <nav class="utility-nav" aria-label="Feed pages">
        {#if data.page > 1}<a class="button quiet" href={filtersUrl(filters, data.page - 1)}>Previous</a>{/if}
        {#if data.hasNext}<a class="button quiet" href={filtersUrl(filters, data.page + 1)}>Next</a>{/if}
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
  border: 1px solid var(--control-border);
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
:is(.feed-menu, .feed-bulk) > summary {
  cursor: pointer;
  list-style: none;
}
:is(.feed-menu, .feed-bulk) > summary::-webkit-details-marker {
  display: none;
}
.feed-menu-panel {
  position: absolute;
  z-index: 5;
  inset-block-start: calc(100% + 5px);
  inset-inline-end: 0;
  display: grid;
  gap: 5px;
  width: min(270px, calc(100vw - 40px));
  margin: 0;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
  box-shadow: 0 5px 16px var(--shadow);
}
.feed-confirmation {
  margin-block: 5px;
  padding: 8px;
  background: var(--paper);
  border-radius: 6px;
}
.feed-confirmation p {
  margin: 0 0 8px;
  font-size: .9rem;
  overflow-wrap: anywhere;
}
.feed-menu-panel .button {
  justify-content: flex-start;
  width: 100%;
  text-align: start;
  white-space: normal;
}
.feed-controls {
  margin-block: 16px;
}
.feed-controls :global(.choice-trigger),
.feed-controls :global(.asset-picker > summary),
.feed-filters .button {
  min-height: 36px;
}
.feed-filters {
  display: flex;
  gap: 5px;
}
@media (max-width: 700px) {
  .feed-title-actions {
    flex-wrap: nowrap;
    gap: 5px;
  }
  .feed-controls {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 6px;
    align-items: stretch;
  }
  .feed-controls .feed-picker {
    min-width: 0;
    max-width: none;
  }
  .feed-controls :global(.choice-trigger),
  .feed-controls :global(.asset-picker > summary),
  .feed-filters .button,
  .feed-title-actions :global(.button) {
    min-height: 44px;
  }
  .feed-controls :global(.asset-picker .asset-panel) {
    inset-inline: auto 0;
  }
  .feed-filters {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .topic-picker {
    grid-column: 1 / -1;
  }
  .feed-filters .button {
    padding-inline: 4px;
    font-size: 13px;
  }
}
.feed-picker,
.topic-picker {
  max-width: min(68vw, 270px);
  min-width: min(150px, 68vw);
}
.feed-picker :global(.choice-panel),
.topic-picker :global(.choice-panel) {
  inset-inline: 0 auto;
}
.feed-filters .active {
  background: var(--nav-active);
}
.feed-filters .unread-badge {
  margin-inline-start: 0;
  background: var(--green);
  color: var(--primary-ink);
}
.feed-refresh {
  display: grid;
  gap: 8px;
  margin-block-end: 14px;
  color: var(--muted);
  font-size: 13px;
}
.feed-refresh-summary {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
}
.feed-refresh-list li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 12px;
}
.feed-refresh-summary p {
  margin: 0;
}
.feed-checking {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.feed-refresh small {
  display: block;
  font-size: inherit;
  overflow-wrap: anywhere;
}
.feed-refresh-list {
  display: grid;
  gap: 8px;
  padding: 0;
  margin: 0;
  list-style: none;
}
@media (max-width: 700px) {
  .feed-refresh .button {
    min-height: 44px;
  }
}
.feed-hide-reason {
  color: var(--muted);
}
.feed-item-menu {
  position: relative;
}
@media (max-width: 700px) {
  .feed-item-menu > summary {
    min-width: 44px;
  }
}
.feed-item-menu-panel {
  position: absolute;
  inset-inline-end: 0;
  inset-block-start: calc(100% + 5px);
  display: grid;
  min-width: max-content;
  gap: 4px;
  padding: 6px;
  z-index: 2;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 8px;
  box-shadow: 0 6px 18px var(--shadow);
}
.feed-item-menu-panel .button {
  width: 100%;
  justify-content: start;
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
@media (max-width: 700px) {
  .feed-actions .button {
    min-height: 44px;
  }
  .feed-actions :is(button.button, .feed-external-link) {
    width: 44px;
    justify-content: center;
    padding: 0;
  }
  .feed-actions :is(button.button, .feed-external-link) > span {
    display: none;
  }
}
</style>
