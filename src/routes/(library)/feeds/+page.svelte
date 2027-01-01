<script lang="ts">
import { MediaQuery } from "svelte/reactivity";
import PageHeader from "#lib/PageHeader.svelte";
import EmptyState from "#lib/EmptyState.svelte";
import InfiniteList from "#lib/InfiniteList.svelte";
import { listWindowUrl } from "#lib/list-window.ts";
import { fromAction } from "svelte/attachments";
import ContinueFeeds from "#lib/ContinueFeeds.svelte";
import FeedCheckStatus from "#lib/FeedCheckStatus.svelte";
import FeedUnsubscribe from "#lib/FeedUnsubscribe.svelte";
import ConfirmationActions from "#lib/ConfirmationActions.svelte";
import { onMount, tick } from "svelte";
import { enhance, type SubmitFunction } from "$app/forms";
import { afterNavigate } from "$app/navigation";
import ChoicePicker from "#lib/ChoicePicker.svelte";
import {
  compactDiscussionCount,
  discussionLabel,
  type FeedDate,
  feedDates,
  feedFilterCookie,
  feedFilterQuery,
  type FeedStatus,
  feedStatuses,
  setFeedFilters,
} from "#lib/feed-view.ts";
import FeedTimestamp from "#lib/FeedTimestamp.svelte";
import Icon from "#lib/Icon.svelte";
import { getFeedRefresh } from "#lib/feed-refresh-context.ts";
import ListThumbnail from "#lib/ListThumbnail.svelte";
import ActionFeedback from "#lib/ActionFeedback.svelte";
import { listSwipe } from "#lib/list-swipe.ts";
import { listAction } from "#lib/list-action.ts";
import ReaderAssetsPicker from "#lib/ReaderAssetsPicker.svelte";
import ShortcutHelp from "#lib/ShortcutHelp.svelte";
import { focusAdjacent, focusListItem } from "#lib/shortcuts.ts";
import { dismissiblePopup } from "#lib/popup-dismissal.ts";
import BookmarkLabels from "#lib/BookmarkLabels.svelte";
import { readerUrl } from "#lib/library-url.ts";
import { listRowTop, restoreListRow } from "#lib/library-return.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
const itemAction = listAction("item");
let source = $derived(data.subscriptions.find(({ id }) => id === data.feed));
let sources = $derived(
  new Map(data.subscriptions.map((feed) => [feed.id, feed.title || new URL(feed.url).hostname])),
);
let folderName = $derived(
  data.folder === "unfiled" ? "Unfiled" : data.folders.find(({ id }) => id === data.folder)?.name,
);
let scopedFeeds = $derived(
  data.subscriptions.filter(
    (feed) => !data.folder || (feed.folder_id ?? "unfiled") === data.folder,
  ),
);
let feedOptions = $derived([
  { value: "", label: `All feeds (${data.allFeedsCount})` },
  {
    value: "folder:unfiled",
    label: `Unfiled (${data.folderCounts.unfiled ?? 0})`,
  },
  ...data.folders.map(({ id, name }) => ({
    value: `folder:${id}`,
    label: `Folder: ${name} (${data.folderCounts[id] ?? 0})`,
  })),
  ...data.subscriptions.map((feed) => ({
    value: `feed:${feed.id}`,
    label: `${sources.get(feed.id)} (${feed.matchingCount})`,
    iconSrc: feedIcon(feed),
  })),
]);
let topicOptions = $derived([
  { value: "", label: "All topics" },
  ...data.topics
    .filter(({ count }) => count > 0)
    .map(({ topic, count }) => ({
      value: topic,
      label: `${topic} (${count})`,
    })),
]);
let emptyTopic = $derived(data.topics.find(({ count }) => count === 0)?.topic);
let sourceIcons = $derived(new Map(data.subscriptions.map((feed) => [feed.id, feedIcon(feed)])));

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
let canReset = $derived(
  data.feed || data.folder || data.hidden || data.status !== "unread" || data.date !== "any",
);

$effect(() => {
  if (data.hidden) return;
  const query = feedFilterQuery(data);
  // Save only after display. Link preloading must not change preferences.
  try {
    // Remove the old, narrower cookie so it can't override the selection on /feeds.
    // biome-ignore lint/suspicious/noDocumentCookie: Migrate the previous cookie path.
    document.cookie = `${feedFilterCookie}=; Path=/feeds; Max-Age=0`;
    // biome-ignore lint/suspicious/noDocumentCookie: Navigation needs the selection on every page.
    document.cookie = `${feedFilterCookie}=${encodeURIComponent(
      query,
    )}; Path=/; SameSite=Lax; Max-Age=${query ? 31536000 : 0}`;
  } catch {
    // Explicit filter URLs still work when cookies are blocked.
  }
});

const statusOptions = feedStatuses.map((value) => ({
  value,
  label: statusLabels[value],
}));
const dateOptions = feedDates.map((value) => ({
  value,
  label: dateLabels[value],
}));
let issues = $derived((source ? [source] : scopedFeeds).filter((feed) => feed.refresh_error));
let latestCheck = $derived(
  scopedFeeds.reduce<Date | null>((latest, feed) => {
    const checked = feed.last_checked_at ?? feed.refreshed_at;
    return checked && (!latest || checked > latest) ? checked : latest;
  }, null),
);
let refreshTime = $derived(source ? (source.last_checked_at ?? source.refreshed_at) : latestCheck);
const phone = new MediaQuery("(max-width: 700px)");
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
let setup = $state<boolean>();
let adding = $derived(setup ?? (form?.add || !data.subscriptions.length));
function closeFeedOptions() {
  if (!feedMenu) return;
  feedMenu.open = false;
  feedMenu.querySelector("summary")?.focus();
}

function toggleSetup() {
  setup = !adding;
  closeFeedOptions();
}

let browserTimeZone = $state("UTC");
onMount(() => {
  browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
});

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
  return query ? `/feeds?${query}` : "/feeds?view=unread";
}

let currentList = $derived(listWindowUrl(filtersUrl(filters, data.page), data.span));

function action(name: string) {
  const params = parameters();
  return `?/${name}${params ? `&${params}` : ""}`;
}

function feedReaderUrl(id: string) {
  const query = new URLSearchParams(parameters());
  if (data.span > 1) query.set("span", String(data.span));
  query.set("listAt", String(data.listedAt));
  return `/feeds/read/${id}?${query}`;
}

let readingViewUrl = $derived.by(() => {
  const query = parameters(filters, 1);
  return query ? `/feeds/reading?${query}` : "/feeds/reading";
});

function moveItem(step: 1 | -1) {
  const active = document.activeElement;
  const links = items?.querySelectorAll<HTMLAnchorElement>(".feed-open");
  return Boolean(
    links &&
      (active === document.body || Array.prototype.includes.call(links, active)) &&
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
  return Array.from(items?.querySelectorAll<HTMLAnchorElement>(".feed-open") ?? []);
}

afterNavigate(({ from, to }) => {
  if (!to) return;
  if (from && feedMenu?.open) feedMenu.open = false;
  const previous = from?.url ?? URL.parse(document.referrer);
  if (
    previous?.origin !== to.url.origin ||
    (!previous.pathname.startsWith("/feeds/read/") && !previous.pathname.startsWith("/read/"))
  )
    return;
  try {
    const saved = JSON.parse(sessionStorage.getItem(scrollKey) ?? "null");
    const path = currentList;
    if (saved?.path === path && Number.isFinite(saved.offset) && Array.isArray(saved.order)) {
      sessionStorage.removeItem(scrollKey);
      void tick().then(() => {
        requestAnimationFrame(() => {
          if (currentList === path) {
            restoreListRow(saved, feedLinks());
          }
        });
      });
    }
  } catch {
    // The feed remains navigable when session storage is unavailable.
  }
});

function rememberPosition(event: MouseEvent & { currentTarget: HTMLAnchorElement }) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  try {
    const links = feedLinks();
    const opened = event.currentTarget.dataset.itemId;
    sessionStorage.setItem(
      scrollKey,
      JSON.stringify({
        path: currentList,
        opened,
        order: links.map((link) => link.dataset.itemId ?? ""),
        offset: window.scrollY,
        rowTop: listRowTop(links.find((link) => link.dataset.itemId === opened)),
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

{#snippet refreshControls()}
  {#if scopedFeeds.length}
    <section class="feed-refresh" aria-label="Feed refresh">
      <div class="feed-refresh-summary">
        {#if !source?.refresh_error}
          <form
            class="feed-check-action"
            method="POST"
            action={action("refresh")}
            {@attach enhance(refreshForm)}>
            <button type="submit" class="button quiet" disabled={checking}>
              {#if phone.current}
                <Icon name="refresh" size={16} />
              {/if}{source ? "Refresh feed" : "Check feeds"}
            </button>
          </form>
        {/if}
        {#key data.feed ?? data.folder}
          <FeedCheckStatus
            {issues}
            {checking}
            {refreshTime}
            formatDate={feedRefresh.formatDate}
            action={action("refresh")}
            enhanceForm={enhance(refreshForm)} />
        {/key}
      </div>
      {#if !checking && form?.refreshMessage}
        <p class="status" role="status">{form.refreshMessage}</p>
      {/if}
    </section>
  {/if}
{/snippet}

<main class="library feed-page">
  <PageHeader
    title={data.hidden ? "Hidden feed items" : "Feeds"}
    back={data.hidden
      ? {
          label: "Back to Feeds",
          href: filtersUrl(
            { ...filters, status: "unread" },
            1,
            data.feed,
            data.folder,
            data.topic,
            false,
          ),
        }
      : undefined}>
    <div class="utility-nav feed-title-actions">
      {#if !data.hidden && data.subscriptions.length}
        <a class="button quiet" href={readingViewUrl} data-sveltekit-preload-data="false"
          ><Icon name="book" size={16} /> Reading view</a
        >
      {/if}
      <ShortcutHelp actions={shortcuts} feedList />
      <details class="feed-menu" bind:this={feedMenu} {@attach fromAction(dismissiblePopup)}>
        <summary class="button quiet" aria-label="Feed options" title="Feed options">
          <Icon name="more" size={16} /> <span>Feed options</span>
        </summary>
        <div class="feed-menu-panel">
          {#if phone.current && scopedFeeds.length}
            {@render refreshControls()}
            <hr>
          {/if}
          <button
            type="button"
            class="button quiet"
            aria-expanded={adding}
            aria-controls="feed-subscribe"
            onclick={toggleSetup}>
            <Icon name="plus" size={16} /> Add feed
          </button>
          <a class="button quiet" href="/feeds/popular"
            ><Icon name="rss" size={16} /> Popular feeds</a
          >
          <a class="button quiet" href="/feeds/manage"
            ><Icon name="settings" size={16} /> Manage feeds</a
          >
          <hr>
          <a class="button quiet" href="/feeds/rules?new=1"
            ><Icon name="add-rule" size={16} /> Create hide rule</a
          >
          <a class="button quiet" href="/feeds/rules"
            ><Icon name="rules" size={16} /> Manage hide rules</a
          >
          {#if !data.hidden}
            <a
              class="button quiet"
              href={filtersUrl(
                { ...filters, status: "all" },
                1,
                data.feed,
                data.folder,
                data.topic,
                true,
              )}
              ><Icon name="hide" size={16} /> Hidden items</a
            >
          {/if}
          <hr>
          <form method="POST" action={action("unreadBadge")} {@attach enhance()}>
            <button
              type="submit"
              class="button quiet"
              name="badge"
              value={data.showUnreadBadge ? "off" : "on"}
              role="switch"
              aria-checked={data.showUnreadBadge}>
              <span>Show unread count in navigation</span>
              <span class="badge-switch" aria-hidden="true"></span>
            </button>
          </form>
          {#if data.matchingUnread || source}
            <hr>
          {/if}
          {#if data.matchingUnread}
            <details class="feed-bulk" bind:this={bulkMenu} {@attach fromAction(dismissiblePopup)}>
              <summary class="button quiet"><Icon name="check" size={16} /> Mark all read</summary>
              <form
                class="feed-confirmation"
                method="POST"
                action={action("markAll")}
                {@attach enhance(() => async ({ result, update }) => {
                  await update();
                  if (result.type === "success" || result.type === "redirect") {
                    if (bulkMenu) bulkMenu.open = false;
                    closeFeedOptions();
                  }
                })}>
                <p>
                  Mark {data.matchingUnread} unread
                  {data.matchingUnread === 1 ? "item" : "items"}{data.date === "today"
                    ? " from today"
                    : data.date === "earlier"
                      ? " from before today"
                      : ""}
                  {source
                    ? ` in ${sources.get(source.id)}`
                    : folderName
                      ? ` in ${folderName}`
                      : " across all feeds"}{data.topic ? ` under ${data.topic}` : ""} as read?
                </p>
                <ConfirmationActions label="Mark all read" destructive={false} />
              </form>
            </details>
          {/if}
          {#if source}
            <FeedUnsubscribe
              id={source.id}
              title={sources.get(source.id) ?? source.url}
              action={action("unsubscribe")} />
          {/if}
        </div>
      </details>
    </div>
  </PageHeader>

  {#if adding}
    <form
      id="feed-subscribe"
      class="feed-subscribe"
      method="POST"
      action={action("subscribe")}
      onsubmit={() => (validating = true)}>
      <div class="utility-nav">
        <label for="feed-url">Feed or website URL</label>
        <a class="button quiet" href="/feeds/popular">Browse popular feeds</a>
      </div>
      <div class="utility-nav">
        <input
          id="feed-url"
          name="url"
          type="text"
          inputmode="url"
          autocomplete="url"
          spellcheck="false"
          autocapitalize="off"
          required
          maxlength="4096"
          placeholder="https://example.com/feed.xml"
          value={form?.sourceUrl ?? ""}>
        <button type="submit" class="button primary">
          {validating ? "Checking…" : "Follow feed"}
        </button>
      </div>
    </form>
    {#if form?.choices?.length}
      <p role="status">Choose a feed to follow.</p>
      <ul class="feed-choices">
        {#each form.choices as choice (choice.url)}
          <li>
            <form method="POST" action={action("subscribe")}>
              <input type="hidden" name="url" value={choice.url}>
              <button type="submit" class="button quiet">{choice.title || choice.url}</button>
              {#if choice.title}
                <small>{choice.url}</small>
              {/if}
            </form>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
  <ActionFeedback toast result={form} />

  {#if data.subscriptions.length || data.folders.length}
    <div class="feed-controls utility-nav">
      <div class="feed-picker">
        <ChoicePicker
          name="feed"
          label="Feed or folder"
          options={feedOptions}
          value={data.feed ? `feed:${data.feed}` : data.folder ? `folder:${data.folder}` : ""}
          searchPlaceholder={feedOptions.length > 8 ? "Find a feed or folder" : undefined}
          hrefFor={(choice) => {
            const [kind, id] = choice.split(":");
            return filtersUrl(
              filters,
              1,
              kind === "feed" ? id : null,
              kind === "folder" ? id : null,
            );
          }} />
      </div>
      <ReaderAssetsPicker
        action={action("readerAssets")}
        mode={data.assetMode}
        filtering={data.trackerFiltering} />
      <nav aria-label="Feed filters" class="feed-filters">
        <ChoicePicker
          name="view"
          label="Reading status"
          options={statusOptions}
          value={data.status}
          count={data.matchingCount}
          hrefFor={(status) => filtersUrl({ ...filters, status }, 1)} />
        <ChoicePicker
          name="date"
          label="Date"
          options={dateOptions}
          value={data.date}
          hrefFor={(date) => filtersUrl({ ...filters, date }, 1)} />
        {#if canReset}
          <a href="/feeds?view=unread" class="reset-filters" aria-label="Reset all feed filters"
            >Reset</a
          >
        {/if}
      </nav>
      {#if topicOptions.length > 1 || emptyTopic}
        <div class="topic-picker">
          <ChoicePicker
            name="topic"
            label="Topic"
            options={topicOptions}
            value={data.topic ?? ""}
            emptySelectionLabel={emptyTopic ? `${emptyTopic} (0)` : undefined}
            searchPlaceholder={topicOptions.length > 8 ? "Find a topic" : undefined}
            hrefFor={(topic) => filtersUrl(filters, 1, data.feed, data.folder, topic || null)} />
        </div>
      {/if}
    </div>

    {#if data.assetMode === "private" && data.items.some((item) => item.thumbnail_key)}
      <p class="feed-empty">Private mode hides feed images.</p>
    {/if}

    {#if !phone.current}
      {@render refreshControls()}
    {/if}

    <InfiniteList
      page={data.page}
      span={data.span}
      hasNext={data.hasNext}
      hrefFor={(page) => filtersUrl(filters, page)}
      paused={itemAction.pending.size > 0 || refreshing}>
      {#if data.items.length}
        <ul
          class="feed-items"
          aria-label="Feed items"
          bind:this={items}
          {@attach fromAction(focusListItem)}
          {@attach fromAction(listSwipe, () => true)}>
          {#each data.items as item (item.id)}
            {const thumbnail = $derived(
              item.thumbnail_key && data.assetMode !== "private"
                ? `/feeds/thumbnail/${item.id}?v=${item.thumbnail_key}`
                : undefined,
            )}
            <li
              data-list-row
              class={{ "feed-unread": !item.read_at, "swipe-item": !item.read_at }}
              data-swipe-immediate>
              {#if !item.read_at}
                <span class="swipe-action" data-swipe-action="state" aria-hidden="true">
                  <Icon name="check" size={23} />Mark read
                </span>
              {/if}
              <div class="bookmark-row feed-row">
                <div class="bookmark-leading">
                  <ListThumbnail
                    fallback="rss"
                    compact={!thumbnail}
                    src={thumbnail ?? sourceIcons.get(item.feed_id)} />
                </div>
                <div class="bookmark-content">
                  <div class="bookmark-meta">
                    <a class="feed-source" href={filtersUrl(filters, 1, item.feed_id, null)}
                      >{sources.get(item.feed_id)}</a
                    >
                    <FeedTimestamp
                      value={item.displayed_at}
                      published={item.has_publication_date}
                      timeZone={data.timeZone} />
                    {#if item.byline}
                      <span><span aria-hidden="true">·&nbsp;</span>{item.byline}</span>
                    {/if}
                    {#if !item.read_at}
                      <span class="unread-indicator">Unread</span>
                    {/if}
                  </div>
                  <h2>
                    <a
                      class="feed-open"
                      data-item-id={item.id}
                      href={feedReaderUrl(item.id)}
                      data-sveltekit-reload
                      onclick={rememberPosition}
                      >{item.title}</a
                    >
                  </h2>
                  {#if item.summary || (data.hidden && item.hidden_by?.length)}
                    <div class="feed-summary">
                      {#if item.summary}
                        <p>{item.summary}</p>
                      {/if}
                      {#if data.hidden && item.hidden_by?.length}
                        <small class="feed-hide-reason"
                          >Hidden by {item.hidden_by.join(", ")}</small
                        >
                      {/if}
                    </div>
                  {/if}
                  <BookmarkLabels collection={item.collection} tags={item.bookmark_tags} />
                </div>
                <div class="row-action">
                  <a
                    class="button icon-only feed-external-link"
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Open original: ${item.title}`}
                    title="Open original">
                    <Icon name="external" size={16} />
                  </a>
                  {#if item.discussion_url}
                    <a
                      class="button icon-only feed-external-link"
                      href={item.discussion_url}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`${discussionLabel(item.discussion_count)}: ${item.title}`}
                      title={discussionLabel(item.discussion_count)}>
                      <Icon name="discussion" size={16} />
                      {#if item.discussion_count !== null}
                        <small class="feed-discussion-count" aria-hidden="true"
                          >{compactDiscussionCount.format(item.discussion_count)}</small
                        >
                      {/if}
                    </a>
                  {/if}
                  {#if item.bookmark_id}
                    {const savedLabel = $derived(
                      item.bookmark_trashed_at
                        ? "In Trash"
                        : item.bookmark_read_at
                          ? "In Library"
                          : "In Read later",
                    )}
                    <a
                      class="button icon-only"
                      href={readerUrl(item.bookmark_id, currentList)}
                      data-item-id={item.id}
                      onclick={rememberPosition}
                      aria-label={`${savedLabel}: ${item.title}`}
                      title={savedLabel}>
                      <Icon
                        name={item.bookmark_trashed_at
                          ? "trash"
                          : item.bookmark_read_at
                            ? "bookmark"
                            : "clock"}
                        size={17} />
                    </a>
                  {:else}
                    <form
                      method="POST"
                      action={action("save")}
                      {@attach enhance(itemAction.submit)}>
                      <input type="hidden" name="item" value={item.id}>
                      <button
                        type="submit"
                        class="button icon-only"
                        name="destination"
                        value="queue"
                        aria-label={`Save to Read later: ${item.title}`}
                        title="Save to Read later"
                        disabled={itemAction.pending.has(item.id)}>
                        <Icon name="clock" size={17} />
                      </button>
                      <button
                        type="submit"
                        class="button icon-only"
                        name="destination"
                        value="library"
                        aria-label={`Add to Library: ${item.title}`}
                        title="Add to Library"
                        disabled={itemAction.pending.has(item.id)}>
                        <Icon name="bookmark-plus" size={17} />
                      </button>
                    </form>
                  {/if}
                  <form method="POST" action={action("mark")} {@attach enhance(itemAction.submit)}>
                    <input type="hidden" name="item" value={item.id}>
                    <button
                      type="submit"
                      class="button icon-only"
                      data-swipe-state={!item.read_at ? "" : undefined}
                      name="state"
                      value={item.read_at ? "unread" : "read"}
                      disabled={itemAction.pending.has(item.id)}
                      aria-label={`${item.read_at ? "Mark unread" : "Mark read"}: ${item.title}`}
                      title={item.read_at ? "Mark unread" : "Mark read"}>
                      <Icon name={item.read_at ? "unread" : "check"} size={18} />
                    </button>
                  </form>
                  {#if data.hidden}
                    <form
                      method="POST"
                      action={action("visibility")}
                      {@attach enhance(itemAction.submit)}>
                      <input type="hidden" name="item" value={item.id}>
                      <button
                        type="submit"
                        class="button quiet"
                        name="visible"
                        value="yes"
                        aria-label={`Show this item: ${item.title}`}
                        disabled={itemAction.pending.has(item.id)}>
                        Show this item
                      </button>
                    </form>
                  {:else if item.keep_visible}
                    <form
                      method="POST"
                      action={action("visibility")}
                      {@attach enhance(itemAction.submit)}>
                      <input type="hidden" name="item" value={item.id}>
                      <button
                        type="submit"
                        class="button quiet"
                        name="visible"
                        value="rules"
                        aria-label={`Apply hide rules again: ${item.title}`}
                        disabled={itemAction.pending.has(item.id)}>
                        Apply hide rules again
                      </button>
                    </form>
                  {/if}
                </div>
              </div>
            </li>
          {/each}
        </ul>
      {:else}
        <EmptyState
          compact
          icon="rss"
          title={`No ${data.hidden ? "hidden " : ""}${data.status === "all" ? "" : data.status + " "}items${data.date === "today" ? " today" : data.date === "earlier" ? " from before today" : ""}.`} />
        <ContinueFeeds links={data.more} />
      {/if}
    </InfiniteList>
  {:else}
    <EmptyState icon="rss" title="No feeds followed yet">
      <p>Follow a feed to see new items here. Only articles you save are added to your library.</p>
      <a href="/feeds/popular">Browse popular feeds <Icon name="arrow-right" size={15} /></a>
    </EmptyState>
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
.feed-title-actions {
  margin-inline-start: auto;
}
.feed-menu-panel {
  position: absolute;
  z-index: 5;
  inset-block-start: calc(100% + 5px);
  inset-inline-end: 0;
  display: grid;
  gap: 2px;
  width: min(284px, calc(100vw - 40px));
  max-height: max(160px, calc(100dvh - 210px));
  overflow-y: auto;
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
  font-size: 0.9rem;
  overflow-wrap: anywhere;
}
.feed-menu-panel hr {
  margin: 4px 6px;
  border: 0;
  border-top: 1px solid var(--line);
}
.feed-menu-panel > :global(.remove-feed:not([open]) > summary),
.feed-menu-panel .button {
  border-color: transparent;
  justify-content: flex-start;
  width: 100%;
  text-align: start;
  white-space: normal;
}
.feed-controls {
  margin-block: 16px;
  gap: 8px;
}
.feed-controls :global(.choice-trigger),
.feed-controls :global(.asset-picker > summary) {
  min-height: 36px;
}
.reset-filters {
  display: flex;
  align-items: center;
  padding-inline: 6px;
  color: var(--green);
  font-size: 14px;
  text-underline-offset: 3px;
}
.feed-filters {
  display: flex;
  gap: inherit;
}
@media (max-width: 700px) {
  .feed-title-actions {
    flex-wrap: nowrap;
    gap: 5px;
  }
  .feed-controls {
    margin-block-end: 8px;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: stretch;
  }
  .feed-controls .feed-picker {
    min-width: 0;
    max-width: none;
  }
  .feed-controls :global(.choice-trigger),
  .feed-controls :global(.asset-picker > summary),
  .feed-menu-panel :global(.button),
  .feed-title-actions :global(.button) {
    min-height: 44px;
  }
  .feed-controls :global(.asset-picker .asset-panel) {
    inset-inline: auto 0;
  }
  .feed-filters,
  .feed-controls .topic-picker {
    grid-column: 1 / -1;
    max-width: none;
  }
  .feed-filters :global(.choice-picker) {
    flex: auto;
    min-width: min-content;
  }
  .feed-filters :global(.choice-trigger) {
    white-space: normal;
  }
}
@media (max-width: 399px) {
  .feed-menu > summary {
    min-width: 44px;
  }
  .feed-menu > summary > span {
    display: none;
  }
}
@media (max-width: 374px) {
  .reset-filters {
    padding-inline: 2px;
  }
  .feed-filters :global(.choice-trigger) {
    gap: 5px;
    padding-inline: 8px;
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
.feed-source {
  color: var(--green);
  text-underline-offset: 0.15em;
}
.feed-filters :global(.choice-panel) {
  inset-inline: 0 auto;
  width: max(100%, 142px);
}
.feed-refresh {
  display: grid;
  gap: 8px;
  margin-block-end: 14px;
  color: var(--muted);
  font-size: 13px;
}
.feed-refresh-summary {
  display: flow-root;
  min-width: 0;
}
.feed-check-action {
  float: inline-end;
  margin-inline-start: 12px;
}
@media (max-width: 700px) and (scripting: enabled) {
  .feed-page > .feed-refresh {
    display: none;
  }
}
@media (max-width: 700px) {
  .feed-menu-panel .feed-refresh {
    margin: 0;
    padding-inline: 10px;
  }
  .feed-menu-panel .feed-check-action {
    float: none;
    margin: 0;
  }
  .feed-menu-panel .feed-check-action .button {
    padding-inline: 0;
  }
  .feed-refresh .status {
    margin: 0;
  }
  .feed-refresh .button {
    min-height: 44px;
  }
}
.feed-hide-reason {
  color: var(--muted);
}
.feed-items {
  margin: 0 0 18px;
  padding: 0;
  list-style: none;
}
.feed-row {
  position: relative;
}
.feed-items h2 {
  margin: 3px 0;
  font-size: 1.2rem;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.feed-row h2 .feed-open {
  display: block;
  white-space: normal;
  overflow-wrap: anywhere;
}
@media (hover: none) and (pointer: coarse) {
  .feed-open::after {
    position: absolute;
    inset: 0;
    content: "";
  }
}
.feed-items li:has(.feed-open:focus) {
  outline: 2px solid var(--green);
  outline-offset: 3px;
}
.feed-row .feed-source,
.feed-row .row-action :is(a, button) {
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
.feed-row .row-action form {
  display: flex;
  flex-wrap: wrap;
  gap: inherit;
}
@media (max-width: 700px) {
  .feed-row:has(:global(.tags)) {
    grid-template-areas: "thumb meta meta" "thumb title title" ". excerpt excerpt" ". tags tags" ". . actions";
  }
  .feed-summary {
    grid-area: excerpt;
  }
  .feed-row .row-action {
    grid-column: 2 / -1;
    flex-wrap: wrap;
  }
  .feed-row .row-action .button.quiet {
    min-height: 44px;
  }
}
</style>
