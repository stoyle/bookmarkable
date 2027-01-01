<script module lang="ts">
import { onImageError } from "#lib/image-error.ts";
import { readingProgress } from "#lib/feed-reading-progress.ts";
import { inlineFeedContent, type ReadingBatch, type ReadingBookmark } from "#lib/feed-reading.ts";

type ExpandedFeedText = Record<string, { text: string; open: boolean }>;

let parked:
  | {
      key: string;
      batches: ReadingBatch[];
      progress: ReturnType<typeof readingProgress>;
      bookmarks: Record<string, ReadingBookmark | null>;
      failedImages: Record<string, boolean>;
      expandedText: ExpandedFeedText;
      offset: number;
    }
  | undefined;
</script>

<script lang="ts">
import { afterNavigate, beforeNavigate, goto } from "$app/navigation";
import { enhance, type SubmitFunction } from "$app/forms";
import { tick, untrack } from "svelte";
import { readingBatch, readingScrollRange, readingScrollState } from "#lib/feed-reading.ts";
import { compactDiscussionCount, discussionLabel } from "#lib/feed-view.ts";
import FeedTimestamp from "#lib/FeedTimestamp.svelte";
import Icon from "#lib/Icon.svelte";
import ContinueFeeds from "#lib/ContinueFeeds.svelte";
import ActionFeedback from "#lib/ActionFeedback.svelte";
import PublisherCaptureNotice from "#lib/PublisherCaptureNotice.svelte";
import { publisherLiveNotice } from "#lib/publisher-capture-notice.ts";
import { readerUrl } from "#lib/library-url.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let key = $derived(`${data.accountId}:${data.context}`);
const restored = untrack(() => (parked?.key === key ? parked : undefined));
let savedOffset = restored?.offset;
const batches = $state(restored?.batches ?? [untrack(() => data.batch)]);
let items = $derived(batches.flatMap((batch) => batch.items));
let next = $derived(batches.at(-1)?.next ?? null);
const progress = restored?.progress ?? readingProgress();
const bookmarks = $state<Record<string, ReadingBookmark | null>>(restored?.bookmarks ?? {});
const savingBookmarks = $state<Record<string, boolean>>({});
let total = $derived(batches[0].total);
let unread = $derived(total - (batches[0].alreadyRead ?? 0) + $progress.unreadChange);
const failedImages = $state<Record<string, boolean>>(restored?.failedImages ?? {});
const expandedText = $state<ExpandedFeedText>(restored?.expandedText ?? {});
const liveArticles = $state<
  Record<
    string,
    {
      html: string;
      language?: string;
      archiveRestriction?: string;
      open: boolean;
    }
  >
>({});
const expanding = $state<Record<string, boolean>>({});
const expansionErrors = $state<Record<string, string>>({});
let loading = $state<Promise<void>>();
let loadFailed = $state(false);
let bar: HTMLElement;
let cards: HTMLDivElement;
let sentinel = $state<HTMLButtonElement>();
let active = false;
let navigation = 0;
let previousScroll = 0;
let batchUrl = $derived(`/feeds/reading/items?${data.context}`);

function itemUrl(id: string) {
  return `/feeds/read/${id}?${data.context}&reading=${id}`;
}

async function toggleExpansion(id: string, clipped: boolean) {
  const existing = expandedText[id] ?? liveArticles[id];
  if (existing) {
    existing.open = !existing.open;
    return;
  }
  if (expanding[id]) return;
  expanding[id] = true;
  delete expansionErrors[id];
  const fallback = "Couldn’t load more. Try again or open the original.";
  try {
    const response = clipped
      ? await fetch(`/feeds/reading/items/${id}`)
      : await fetch(`/feeds/read/${id}/document?assets=private&layout=reader&open=0`, {
          method: "POST",
        });
    const content = inlineFeedContent.parse(await response.json());
    if (!response.ok) {
      expansionErrors[id] = content.error || fallback;
    } else if (clipped && content.text) {
      expandedText[id] = { text: content.text, open: true };
    } else if (!clipped && content.html) {
      const { html, language, archiveRestriction } = content;
      liveArticles[id] = { html, language, archiveRestriction, open: true };
    } else expansionErrors[id] = fallback;
  } catch {
    expansionErrors[id] = fallback;
  } finally {
    delete expanding[id];
  }
}

async function fetchBatch(offset: number) {
  const response = await fetch(`${batchUrl}&offset=${offset}`);
  if (!response.ok) throw new Error("Couldn’t load feed items.");
  return readingBatch.parse(await response.json());
}

function loadMore() {
  if (next === null) return;
  loading ??= appendBatches(next);
  return loading;
}

async function appendBatches(offset: number) {
  loadFailed = false;
  try {
    // A snapshot page can be empty if its entries were hidden or expired.
    while (true) {
      const batch = await fetchBatch(offset);
      batches.push(batch);
      if (batch.items.length || batch.next === null) break;
      offset = batch.next;
    }
  } catch {
    loadFailed = true;
  } finally {
    loading = undefined;
  }
}

$effect(() => {
  if (!sentinel || loading || loadFailed) return;
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (entry.isIntersecting) void loadMore();
    },
    { rootMargin: "700px 0px" },
  );
  observer.observe(sentinel);
  return () => observer.disconnect();
});

async function refreshBookmarks(index: number, ids: (string | null | undefined)[]) {
  try {
    const batch = await fetchBatch(index ? (batches[index - 1].next ?? 0) : 0);
    for (const item of batch.items) {
      if (ids.includes(item.id)) bookmarks[item.id] = item.bookmark;
    }
  } catch {
    // The saved bookmark is visible in the library even if this refresh fails.
  }
}

const saveBookmark: SubmitFunction = ({ formData, cancel }) => {
  const id = formData.get("item");
  if (typeof id !== "string" || savingBookmarks[id]) return cancel();
  savingBookmarks[id] = true;
  return async ({ result, update }) => {
    try {
      await update({ refreshAll: false });
      if (result.type === "success") {
        const index = batches.findIndex((batch) => batch.items.some((item) => item.id === id));
        if (index >= 0) await refreshBookmarks(index, [id]);
      }
    } finally {
      delete savingBookmarks[id];
    }
  };
};

const bookmarkLabels = {
  queue: "In Read later",
  library: "In Library",
  trash: "In Trash",
} as const;

beforeNavigate(({ to }) => {
  navigation++;
  active = false;
  const path = to?.url.pathname;
  if (!path?.startsWith("/feeds/read/") && !path?.startsWith("/read/")) return;
  parked = {
    key,
    batches: [...batches],
    bookmarks,
    failedImages,
    expandedText,
    progress,
    offset: window.scrollY,
  };
});

afterNavigate(async ({ from, to }) => {
  if (!to) return;
  const current = navigation;
  let anchor = to.url.hash ? document.getElementById(to.url.hash.slice(1)) : null;
  if (savedOffset !== undefined) {
    await tick();
    if (current !== navigation) return;
    window.scrollTo({ top: savedOffset, behavior: "instant" });
    savedOffset = undefined;
    const ids = [
      from?.url.searchParams.get("reading"),
      to.url.hash.slice("#item-".length),
      from?.url.pathname.split("/").at(-1),
    ];
    batches.forEach((batch, index) => {
      if (batch.items.some(({ id }) => ids.includes(id))) {
        void refreshBookmarks(index, ids);
      }
    });
  } else if (to.url.hash.startsWith("#item-")) {
    while (!anchor && next !== null && !loadFailed) {
      await loadMore();
      await tick();
      if (current !== navigation) return;
      anchor = document.getElementById(to.url.hash.slice(1));
    }
    anchor?.scrollIntoView();
  }
  previousScroll = window.scrollY;
  active = true;
});

function keydown(event: KeyboardEvent) {
  if (
    event.key === "Escape" &&
    !event.defaultPrevented &&
    !document.querySelector("dialog[open]")
  ) {
    exit?.click();
  }
}

let finishing = $state(false);

async function continueReading(event: MouseEvent & { currentTarget: HTMLAnchorElement }) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    data.status === "read"
  )
    return;
  event.preventDefault();
  if (finishing) return;
  finishing = true;
  const href = event.currentTarget.href;
  const current = navigation;
  try {
    if ((await progress.finish(items)) && current === navigation) {
      await goto(href, { invalidate: ["app:feeds"] });
    }
  } finally {
    finishing = false;
  }
}

function scrolled() {
  const current = window.scrollY;
  const previous = previousScroll;
  previousScroll = current;
  if (!active || finishing || !cards || !bar || current === previous || document.hidden) {
    return;
  }
  const state = readingScrollState(data.status, current > previous);
  if (state === null) return;

  const line = bar.getBoundingClientRect().bottom;
  const range = readingScrollRange(cards.children, line, previous, current);
  if (!range) return;
  const { start, end } = range;
  progress.setRead(items.slice(start, end), state);
  void progress.save();
}

let exit: HTMLAnchorElement;
</script>

<svelte:head>
  <title>Reading view · Bookmarkable</title>
</svelte:head>

<svelte:window onscroll={scrolled} onkeydown={keydown} />

<div class="reader-chrome">
  <nav class="reader-bar reading-bar" bind:this={bar} aria-label="Feed reading navigation">
    <a
      class="reader-back"
      href={data.back}
      bind:this={exit}
      aria-label="Back to Feeds"
      aria-keyshortcuts="Escape">
      <Icon name="arrow-left" size={18} /><span>Back to Feeds</span>
    </a>
    <div class="reading-progress">
      <h1>Reading view</h1>
      <p>{data.status === "read" ? `${total} read` : `${unread} of ${total} unread`}</p>
    </div>
  </nav>
</div>

<main class="reader reading-stream">
  {#if $progress.failed}
    <div class="read-error" role="status">
      Reading status couldn’t be saved.
      <button type="button" class="button quiet" onclick={() => progress.save(true)}>Retry</button>
    </div>
  {/if}
  <div bind:this={cards}>
    {#each items as item (item.id)}
      {const bookmark = $derived(item.id in bookmarks ? bookmarks[item.id] : item.bookmark)}
      {const text = $derived(expandedText[item.id])}
      {const live = $derived(liveArticles[item.id])}
      {const expanded = $derived(Boolean(text?.open || live?.open))}
      {const samePreview = $derived(text?.text.startsWith(item.text) ?? true)}
      <article id={`item-${item.id}`} class="reading-item">
        <header>
          <p class="bookmark-meta">
            <span>{item.source}</span>
            <FeedTimestamp
              value={item.displayedAt}
              published={item.hasPublicationDate}
              timeZone={data.timeZone} />
          </p>
          <h2><a href={itemUrl(item.id)}>{item.title}</a></h2>
          {#if item.byline}
            <p class="bookmark-meta">{item.byline}</p>
          {/if}
        </header>
        {#if item.thumbnail && !failedImages[item.id]}
          <img
            class="reading-image"
            src={item.thumbnail}
            alt=""
            loading="lazy"
            decoding="async"
            {@attach onImageError(() => {
              failedImages[item.id] = true;
            })}>
        {/if}
        {#if item.text && (!text?.open || samePreview)}
          <div class="article-body stream-text">{item.text}</div>
        {/if}
        <footer>
          {#if item.clipped || !item.text}
            <button
              type="button"
              class="button quiet reading-continue"
              aria-expanded={expanded}
              aria-controls={`expanded-${item.id}`}
              aria-disabled={Boolean(expanding[item.id])}
              onclick={() => toggleExpansion(item.id, item.clipped)}>
              {expanding[item.id] ? "Loading…" : expanded ? "Show less" : "Continue reading"}
              <Icon name="chevron-down" size={16} />
            </button>
          {/if}
          <div class="feed-reader-actions">
            <a
              class="button quiet feed-external-link"
              href={item.url}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open original: ${item.title}`}
              title="Open original">
              <Icon name="external" size={17} /><span>Open original</span>
            </a>
            {#if item.discussionUrl}
              <a
                class="button quiet feed-external-link"
                href={item.discussionUrl}
                target="_blank"
                rel="noreferrer"
                aria-label={`${discussionLabel(item.discussionCount)}: ${item.title}`}
                title={discussionLabel(item.discussionCount)}>
                <Icon name="discussion" size={17} /><span>Open discussion</span>
                {#if item.discussionCount !== null}
                  <small class="feed-discussion-count" aria-hidden="true"
                    >{compactDiscussionCount.format(item.discussionCount)}</small
                  >
                {/if}
              </a>
            {/if}
            {#if bookmark}
              <a
                class="button quiet"
                href={readerUrl(bookmark.id, `/feeds/reading?${data.context}#item-${item.id}`)}
                aria-label={`${bookmarkLabels[bookmark.location]}: ${item.title}`}
                title={bookmarkLabels[bookmark.location]}>
                <Icon
                  name={bookmark.location === "trash"
                    ? "trash"
                    : bookmark.location === "library"
                      ? "bookmark"
                      : "clock"}
                  size={17} />
                <span>{bookmarkLabels[bookmark.location]}</span>
              </a>
            {:else}
              <form method="POST" action={`?/save&${data.context}`} {@attach enhance(saveBookmark)}>
                <input type="hidden" name="item" value={item.id}>
                <button
                  type="submit"
                  class="button quiet"
                  name="destination"
                  value="queue"
                  disabled={savingBookmarks[item.id]}
                  aria-label={`Save to Read later: ${item.title}`}
                  title="Save to Read later">
                  <Icon name="clock" size={17} /><span>Save to Read later</span>
                </button>
                <button
                  type="submit"
                  class="button quiet"
                  name="destination"
                  value="library"
                  disabled={savingBookmarks[item.id]}
                  aria-label={`Add to Library: ${item.title}`}
                  title="Add to Library">
                  <Icon name="bookmark-plus" size={17} /><span>Add to Library</span>
                </button>
              </form>
            {/if}
          </div>
        </footer>
        {#if item.clipped || !item.text}
          <div
            id={`expanded-${item.id}`}
            class="expanded-content"
            hidden={!expanded && !expansionErrors[item.id]}>
            {#if text?.open}
              <div class="article-body stream-text">
                {samePreview ? text.text.slice(item.text.length).trimStart() : text.text}
              </div>
            {:else if live?.open}
              {const notice = $derived(publisherLiveNotice(live.archiveRestriction))}
              {#if notice}
                <PublisherCaptureNotice {notice} originalUrl={item.url} />
              {/if}
              <div class="article-body" lang={live.language}>{@html live.html}</div>
            {:else if expansionErrors[item.id]}
              <p class="status failure" role="status">{expansionErrors[item.id]}</p>
            {/if}
          </div>
        {/if}
      </article>
    {/each}
  </div>
  {#if next !== null}
    <div class="stream-end">
      <button
        type="button"
        class="button quiet"
        bind:this={sentinel}
        disabled={Boolean(loading)}
        onclick={loadMore}>
        {loading ? "Loading…" : loadFailed ? "Couldn’t load more. Retry" : "Load more"}
      </button>
    </div>
  {:else}
    <div class={["stream-end", { "end-of-queue": items.length > 0 }]}>
      <p>{items.length ? "End of this reading queue." : "No feed items match this view."}</p>
      {#if finishing}
        <p role="status">Saving reading progress…</p>
      {:else if $progress.failed}
        <p role="alert">Couldn’t save reading progress. Choose a link to try again.</p>
      {/if}
      <ContinueFeeds links={data.more} onclick={continueReading} />
    </div>
  {/if}
</main>
<ActionFeedback toast result={form} />

<style>
:global(html:has(.reading-stream)) {
  /* Changes in article height should never scroll the reading queue. */
  overflow-anchor: none;
}
.reading-bar {
  min-height: 48px;
}
.reading-progress {
  display: flex;
  flex-wrap: wrap;
  justify-content: end;
  align-items: baseline;
  gap: 2px 14px;
  text-align: end;
}
.reading-progress p {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.reading-bar h1 {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
  font-weight: 650;
}
.reading-stream {
  padding-block-start: clamp(24px, 5vw, 56px);
}
.reading-item {
  scroll-margin-top: 64px;
  padding-block: clamp(24px, 5vw, 48px);
  border-bottom: 1px solid var(--line);
  overflow-wrap: anywhere;
}
.reading-item:first-child {
  padding-block-start: 0;
}
.reading-item header {
  margin-bottom: 20px;
}
.reading-item h2 {
  font: 400 clamp(30px, 6vw, 44px) / 1.08 var(--serif);
  margin: 8px 0;
}
.reading-item h2 a {
  color: inherit;
  text-decoration: none;
}
.reading-item h2 a:hover {
  text-decoration: underline;
}
.reading-image {
  display: block;
  width: 100%;
  aspect-ratio: 2 / 1;
  object-fit: contain;
  margin-block-end: 20px;
}
.stream-text {
  white-space: pre-line;
}
.expanded-content {
  margin-block-start: 16px;
}
.reading-continue[aria-expanded="true"] :global(svg) {
  transform: rotate(180deg);
}
footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 18px;
}
@media (max-width: 700px) {
  .reading-progress {
    justify-content: space-between;
    padding-inline: 6px 8px;
  }
  .reading-bar h1 {
    color: var(--ink);
  }
  .reading-progress p {
    font-size: 13px;
  }
  .reading-item {
    padding-block: 20px;
  }
  footer {
    margin-top: 12px;
  }
  .reading-continue {
    min-height: 44px;
    padding-inline: 0 8px;
    border-color: transparent;
    background: transparent;
  }
}
.stream-end {
  padding-block: 28px;
  text-align: center;
  color: var(--muted);
}
.stream-end :global(nav) {
  margin-inline: auto;
}
.end-of-queue {
  min-height: 100svh;
}
.read-error {
  position: fixed;
  z-index: 5;
  inset: auto 12px max(12px, env(safe-area-inset-bottom)) auto;
  padding: 8px;
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: 8px;
}
</style>
