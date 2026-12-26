<script lang="ts">
import { fromAction } from "svelte/attachments";
import { enhance } from "$app/forms";
import { onMount, untrack } from "svelte";
import { goto, invalidate } from "$app/navigation";
import Icon from "#lib/Icon.svelte";
import { compactDiscussionCount, discussionLabel } from "#lib/feed-view.ts";
import { mobileReaderToolbar } from "#lib/mobile-reader-toolbar.ts";
import type { BlockedReaderAsset } from "#lib/reader-asset-notice.ts";
import ReaderAssetNotice from "#lib/ReaderAssetNotice.svelte";
import PublisherCaptureNotice from "#lib/PublisherCaptureNotice.svelte";
import { publisherCaptureNotice, publisherLiveNotice } from "#lib/publisher-capture-notice.ts";
import ReaderAssetsPicker from "#lib/ReaderAssetsPicker.svelte";
import { readingOffset } from "#lib/reading-progress.ts";
import ReaderTop from "#lib/ReaderTop.svelte";
import ReaderNeighbors from "#lib/ReaderNeighbors.svelte";
import { readerSwipe, type ReaderSwipeDirection } from "#lib/reader-swipe.ts";
import { animateReaderNeighbors } from "#lib/reader-navigation-transition.ts";
import {
  feedFrameFailureEvent,
  feedFrameReadyEvent,
  readerAssetShortcuts,
} from "#lib/reader-assets.ts";
import ShortcutHelp from "#lib/ShortcutHelp.svelte";
import { feedBookmarkKeys, feedLoadArticleKey } from "#lib/shortcuts.ts";
import { readerUrl } from "#lib/library-url.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let article = $state<{
  html?: string;
  archiveRestriction?: string;
  title?: string;
  byline?: string | null;
  language?: string;
  error?: string;
  publisherRestriction?: string;
  blocked?: BlockedReaderAsset[];
}>();
let retry = $state(0);
let originalFailure = $state<{ error: string; publisherRestriction?: string }>();
let itemId = $derived(data.item.id);
let mode = $derived(data.assetMode);
let style = $derived(data.style);
let fullArticle = $derived(data.fullArticle);
let title = $derived((fullArticle && article?.title) || data.item.title);
let originalLayout = $derived(fullArticle && style === "original" && !originalFailure);
let originalUrl = $derived(`/feeds/read/${itemId}/original?assets=${mode}`);
let failure = $derived(
  fullArticle
    ? style === "original"
      ? originalFailure
      : article?.error
        ? article
        : undefined
    : undefined,
);
let feedText = $derived(data.item.reader_text || data.item.summary);
let backLink = $state<HTMLAnchorElement>();
let previousItem = $derived(data.item.previous_id ? itemUrl(data.item.previous_id) : null);
let nextItem = $derived(data.item.next_id ? itemUrl(data.item.next_id) : null);
animateReaderNeighbors(() =>
  fullArticle ? undefined : { previous: previousItem, next: nextItem },
);
let originalLink: HTMLAnchorElement | undefined;
let loadArticleLink = $state<HTMLAnchorElement>();
let stateButton = $state<HTMLButtonElement>();
let saveForLater = $state<HTMLButtonElement>();
let addToLibrary = $state<HTMLButtonElement>();
let saving = $state(false);
let mounted = $state(false);
let slowOriginal = $state(false);
let frame = $state<HTMLIFrameElement>();
let scrollY = $state(0);
let scrolledFrame = $state<HTMLIFrameElement>();
let pastReaderStart = $derived(originalLayout ? frame && scrolledFrame === frame : scrollY > 80);
let loadedFrame = $state<HTMLIFrameElement>();
let originalLiveNotice = $state<ReturnType<typeof publisherLiveNotice>>();
let modePicker = $state<HTMLDetailsElement>();
let openedItem = $state<string>();
let resume = $derived(data.resume);
function viewQuery(full: boolean) {
  const query = new URLSearchParams(data.context);
  if (openedItem === itemId || resume) query.set("resume", "1");
  if (full) query.set("article", "1");
  return query;
}
function querySuffix(query: URLSearchParams, prefix = "?") {
  return query.size ? `${prefix}${query}` : "";
}
let articleUrl = $derived(itemUrl(itemId, querySuffix(viewQuery(true))));
let feedUrl = $derived(itemUrl(itemId, querySuffix(viewQuery(false))));
let actionContext = $derived(querySuffix(viewQuery(fullArticle), "&"));
let privateUrl = $derived.by(() => {
  const query = viewQuery(true);
  query.set("assets", "private");
  return `?${query}`;
});
let assetAction = $derived.by(() => {
  const query = viewQuery(fullArticle);
  return `?/readerAssets${querySuffix(query, "&")}`;
});
let date = $derived(
  new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeZone: data.timeZone,
  }),
);

function itemUrl(id: string, context = data.context) {
  return `/feeds/read/${id}${context}`;
}

onMount(() => {
  mounted = true;
});

function activate(element?: HTMLAnchorElement | HTMLButtonElement) {
  if (!element || (element instanceof HTMLButtonElement && element.disabled)) {
    return false;
  }
  element.click();
}

function browse(href: string | null) {
  if (!href) return false;
  void goto(href);
  return true;
}

function swipeItem(direction: ReaderSwipeDirection) {
  return !saving && browse(direction === "next" ? nextItem : previousItem);
}

const shortcuts = {
  ...readerAssetShortcuts(() => modePicker),
  n: () => browse(nextItem),
  p: () => browse(previousItem),
  ArrowRight: () => browse(nextItem),
  ArrowLeft: () => browse(previousItem),
  o: () => activate(originalLink),
  [feedLoadArticleKey]: () => activate(loadArticleLink),
  m: () => activate(stateButton),
  [feedBookmarkKeys.queue]: () => !saving && activate(saveForLater),
  [feedBookmarkKeys.library]: () => !saving && activate(addToLibrary),
  Escape: () => {
    if (modePicker?.open) {
      modePicker.open = false;
      modePicker.querySelector<HTMLElement>("summary")?.focus();
    } else backLink?.click();
  },
};

$effect(() => {
  originalUrl;
  fullArticle;
  retry;
  slowOriginal = false;
  originalFailure = undefined;
  if (!mounted || !fullArticle || style !== "original") return;
  const timeout = window.setTimeout(() => {
    if (!frame || frame !== loadedFrame) {
      slowOriginal = true;
    }
  }, 22_000);
  return () => window.clearTimeout(timeout);
});

function receiveOriginalStatus(event: MessageEvent) {
  if (!frame || event.source !== frame.contentWindow || event.origin !== "null") return;
  if (event.data?.type === "bookmarkable-position" && event.data.kind === "scroll") {
    const offset = readingOffset(event.data.offset);
    if (offset !== null) scrolledFrame = offset > 80 ? frame : undefined;
    return;
  }
  if (event.data?.type === feedFrameReadyEvent) {
    scrolledFrame = undefined;
    loadedFrame = frame;
    originalLiveNotice = publisherLiveNotice(
      typeof event.data.archiveRestriction === "string" ? event.data.archiveRestriction : undefined,
    );
    return;
  }
  if (
    event.data?.type !== feedFrameFailureEvent ||
    event.data.itemId !== itemId ||
    typeof event.data.error !== "string"
  )
    return;
  originalFailure = {
    error: event.data.error,
    publisherRestriction:
      typeof event.data.publisherRestriction === "string"
        ? event.data.publisherRestriction
        : undefined,
  };
}

$effect(() => {
  const id = itemId;
  const assets = mode;
  retry;
  const continuing = data.reading || resume || untrack(() => openedItem === id);
  if (continuing) openedItem = id;
  const layout = fullArticle ? style : "feed";
  const query = new URLSearchParams({
    assets,
    layout,
    open: continuing ? "0" : "1",
  });
  const controller = new AbortController();
  article = undefined;
  if (layout !== "reader" && continuing) return;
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

<svelte:head>
  <title>{title} · Bookmarkable</title>
</svelte:head>
<svelte:window bind:scrollY onmessage={receiveOriginalStatus} />

<div class={["reading-layout feed-reading-layout", { "original-feed-reader": originalLayout }]}>
  <div
    class="reader-chrome"
    {@attach fromAction(mobileReaderToolbar, () => (originalLayout ? frame : undefined))}>
    <nav class="reader-bar" aria-label="Feed reader navigation">
      <a
        class="reader-back"
        href={data.back}
        bind:this={backLink}
        data-sveltekit-reload={!data.reading}
        aria-keyshortcuts="Escape"
        aria-label={data.reading ? "Back to Reading view" : "Back to Feeds"}>
        <Icon name="arrow-left" size={18} /><span
          >{data.reading ? "Back to Reading view" : "Back to Feeds"}</span
        >
      </a>
      <div class="reader-actions">
        <ReaderAssetsPicker
          action={assetAction}
          {mode}
          filtering={data.trackerFiltering}
          toolbar
          bind:element={modePicker} />
        <ReaderNeighbors
          previous={previousItem}
          next={nextItem}
          feed
          nextUnread={data.status === "unread" && !data.position}
          position={data.position} />
        <ShortcutHelp actions={shortcuts} feedReader mobilePalette {frame} onSwipe={swipeItem} />
      </div>
    </nav>

    {#if originalLayout}
      <div class="feed-original-actions">
        {@render articleActions()}
        {@render feedback()}
      </div>
      {#if frame && loadedFrame === frame && originalLiveNotice}
        <PublisherCaptureNotice notice={originalLiveNotice} originalUrl={data.item.url} />
      {/if}
    {/if}
  </div>

  {#if originalLayout}
    <main class="original-page" {@attach fromAction(readerSwipe, () => swipeItem)}>
      <h1 class="visually-hidden">{data.item.title}</h1>
      {#if !frame || loadedFrame !== frame}
        <div class="reader-asset-loading">
          {#if slowOriginal}
            <span role="status">Original layout timed out.</span>
          {:else}
            <span class="loading-spinner" aria-hidden="true"></span>
            <span role="status">Preparing original layout…</span>
          {/if}
          {#if slowOriginal}
            <button class="button quiet" type="button" onclick={() => retry++}>Retry</button>
            <a class="button quiet" href={data.item.url} target="_blank" rel="noreferrer"
              >Open original</a
            >
          {/if}
          <a class="button quiet" href={privateUrl} data-sveltekit-reload>Read in Private</a>
        </div>
      {/if}
      {#if mounted && !slowOriginal}
        {#key `${originalUrl}:${retry}`}
          <iframe
            bind:this={frame}
            src={originalUrl}
            title={`Original layout for ${data.item.title}`}
            sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
            referrerpolicy="no-referrer"></iframe>
        {/key}
      {/if}
    </main>
  {:else}
    <main class="reader" {@attach fromAction(readerSwipe, () => swipeItem)}>
      <header class="reader-heading">
        <p class="bookmark-meta">
          <span>{data.item.feed_title || new URL(data.item.feed_url).hostname}</span>
          <span aria-hidden="true">·</span>
          <time datetime={data.item.displayed_at.toISOString()}
            >{date.format(data.item.displayed_at)}</time
          >
        </p>
        <h1 lang={fullArticle ? article?.language : undefined}>{title}</h1>
        {#if fullArticle && article?.byline}
          <p class="feed-byline">{article.byline}</p>
        {:else if data.item.byline}
          <p class="feed-byline">{data.item.byline}</p>
        {/if}
        {@render articleActions()}
        {@render feedback()}
      </header>

      {#if fullArticle && article?.blocked?.length}
        <ReaderAssetNotice blocked={article.blocked} />
      {/if}
      {#if !fullArticle}
        {@render feedExcerpt()}
        {#if !feedText}
          <p>This item doesn’t include any feed text.</p>
        {/if}
        <a
          class="button primary"
          href={articleUrl}
          bind:this={loadArticleLink}
          aria-keyshortcuts={feedLoadArticleKey.toUpperCase()}
          >Load full article</a
        >
      {:else if article?.html}
        {const notice = $derived(publisherLiveNotice(article.archiveRestriction))}
        {#if notice}
          <PublisherCaptureNotice {notice} originalUrl={data.item.url} />
        {/if}
        <article class="article-body" lang={article.language}>{@html article.html}</article>
      {:else if failure}
        {const restriction = $derived(publisherCaptureNotice(failure.publisherRestriction))}
        <div role="status">
          <PublisherCaptureNotice
            notice={restriction ?? {
              title: "Live article unavailable",
              detail: failure.error ?? "The live article couldn’t be loaded.",
            }}
            originalUrl={data.item.url} />
        </div>
        {#if mode !== "private" && !restriction}
          <a class="button quiet" href={privateUrl} data-sveltekit-reload>Read in Private</a>
        {/if}
        {@render feedExcerpt()}
        {#if !restriction || failure.publisherRestriction === "robots_unavailable"}
          <button type="button" class="button quiet" onclick={() => retry++}>Retry</button>
        {/if}
      {:else}
        <p class="status" role="status">Loading article…</p>
        <noscript><p>Open the original article to read it.</p></noscript>
      {/if}
    </main>
  {/if}
  <div class="article-reader-bottom">
    <ReaderNeighbors
      previous={previousItem}
      next={nextItem}
      feed
      nextUnread={data.status === "unread" && !data.position}
      position={data.position}
      mobile />
    {#if pastReaderStart && backLink}
      <ReaderTop back={backLink} frame={originalLayout ? frame : undefined} />
    {/if}
  </div>
</div>

{#snippet feedExcerpt()}
  {#if feedText}
    <section class="feed-excerpt" aria-label="From the feed">
      <h2>From the feed</h2>
      <div class="article-body">{feedText}</div>
    </section>
  {/if}
{/snippet}

{#snippet articleActions()}
  {const stateLabel = $derived(data.item.read_at ? "Mark unread" : "Mark read")}
  <div class="feed-reader-actions">
    {#if fullArticle}
      <a class="button quiet" href={feedUrl} aria-label="Show feed text" title="Show feed text">
        <Icon name="rss" size={17} /><span>Show feed text</span>
      </a>
    {/if}
    <a
      class="button quiet feed-external-link"
      href={data.item.url}
      target="_blank"
      rel="noreferrer"
      bind:this={originalLink}
      aria-label="Open original"
      title="Open original"
      aria-keyshortcuts="O">
      <Icon name="external" size={17} /><span>Open original</span>
    </a>
    {#if data.item.discussion_url}
      <a
        class="button quiet feed-external-link"
        href={data.item.discussion_url}
        target="_blank"
        rel="noreferrer"
        aria-label={discussionLabel(data.item.discussion_count)}
        title={discussionLabel(data.item.discussion_count)}>
        <Icon name="discussion" size={17} /><span>Open discussion</span>
        {#if data.item.discussion_count !== null}
          <small class="feed-discussion-count" aria-hidden="true"
            >{compactDiscussionCount.format(data.item.discussion_count)}</small
          >
        {/if}
      </a>
    {/if}
    {#if data.item.bookmark_id}
      {const savedLabel = $derived(
        data.item.bookmark_trashed_at
          ? "In Trash"
          : data.item.bookmark_read_at
            ? "In Library"
            : "In Read later",
      )}
      <a
        class="button quiet"
        href={readerUrl(
          data.item.bookmark_id,
          itemUrl(itemId, querySuffix(viewQuery(fullArticle))),
        )}
        data-sveltekit-reload
        aria-label={savedLabel}
        title={savedLabel}>
        <Icon
          name={data.item.bookmark_trashed_at
            ? "trash"
            : data.item.bookmark_read_at
              ? "bookmark"
              : "clock"}
          size={17} />
        <span>{savedLabel}</span>
      </a>
    {:else}
      <form
        method="POST"
        action={`?/save${actionContext}`}
        {@attach fromAction(enhance, () => ({ cancel }) => {
          if (saving) return cancel();
          saving = true;
          return async ({ update }) => {
            try {
              await update();
            } finally {
              saving = false;
            }
          };
        })}>
        <input type="hidden" name="item" value={data.item.id}>
        <button
          type="submit"
          class="button quiet"
          name="destination"
          value="queue"
          bind:this={saveForLater}
          disabled={saving}
          aria-keyshortcuts={feedBookmarkKeys.queue.toUpperCase()}
          aria-label="Save to Read later"
          title="Save to Read later">
          <Icon name="clock" size={17} /><span>Save to Read later</span>
        </button>
        <button
          type="submit"
          class="button quiet"
          name="destination"
          value="library"
          bind:this={addToLibrary}
          disabled={saving}
          aria-keyshortcuts={feedBookmarkKeys.library.toUpperCase()}
          aria-label="Add to Library"
          title="Add to Library">
          <Icon name="bookmark-plus" size={17} /><span>Add to Library</span>
        </button>
      </form>
    {/if}
    {#if !data.reading}
      <form method="POST" action={`?/mark${actionContext}`} {@attach fromAction(enhance)}>
        <input type="hidden" name="item" value={data.item.id}>
        <button
          type="submit"
          class="button quiet"
          name="state"
          value={data.item.read_at ? "unread" : "read"}
          disabled={!article && openedItem !== itemId}
          bind:this={stateButton}
          aria-keyshortcuts="M"
          aria-label={stateLabel}
          title={stateLabel}>
          <Icon name={data.item.read_at ? "unread" : "check"} size={17} /><span>{stateLabel}</span>
        </button>
      </form>
    {/if}
  </div>
{/snippet}

{#snippet feedback()}
  {#if form?.error}
    <p class="status failure" role="alert">{form.error}</p>
  {:else if form?.message}
    <p class="status" role="status">{form.message}</p>
  {/if}
{/snippet}

<style>
.feed-reading-layout {
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
}
.feed-reading-layout > .reader {
  flex: 1;
  margin-block: 0;
}
.reader-heading .feed-byline {
  margin-block-start: 8px;
}
.original-feed-reader {
  height: 100dvh;
}
.feed-original-actions {
  padding: 4px clamp(12px, 3vw, 40px);
  border-bottom: 1px solid var(--line);
}
.feed-original-actions .feed-reader-actions {
  margin-top: 0;
}
.feed-reader-actions {
  margin-top: 16px;
}
.feed-reader-actions .button:not(.feed-external-link) > :global(svg) {
  display: none;
}
@media (max-width: 700px) {
  .feed-original-actions {
    padding-inline: 8px;
  }
  .feed-reader-actions .button:not(.feed-external-link) > :global(svg) {
    display: block;
  }
}
.feed-excerpt {
  margin-block: 1.5rem;
}
.feed-excerpt h2 {
  font-size: 1rem;
  color: var(--muted);
}
.feed-excerpt .article-body {
  white-space: pre-line;
  overflow-wrap: anywhere;
}
</style>
