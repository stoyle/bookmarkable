<script lang="ts">
import { enhance } from "$app/forms";
import { onMount, untrack } from "svelte";
import { goto, invalidate } from "$app/navigation";
import Icon from "#lib/Icon.svelte";
import { mobileReaderToolbar } from "#lib/mobile-reader-toolbar.ts";
import type { BlockedReaderAsset } from "#lib/reader-asset-notice.ts";
import ReaderAssetNotice from "#lib/ReaderAssetNotice.svelte";
import PublisherCaptureNotice from "#lib/PublisherCaptureNotice.svelte";
import LiveArticle from "#lib/LiveArticle.svelte";
import {
  allowsLiveArticle,
  publisherCaptureNotice,
} from "#lib/publisher-capture-notice.ts";
import ReaderAssetsPicker from "#lib/ReaderAssetsPicker.svelte";
import {
  feedFrameFailureEvent,
  originalFallbackParam,
  originalFrameReadyEvent,
  readerAssetShortcuts,
  switchReaderLayout,
} from "#lib/reader-assets.ts";
import ShortcutHelp from "#lib/ShortcutHelp.svelte";
import { feedBookmarkKeys } from "#lib/shortcuts.ts";
import { readerUrl } from "#lib/library-url.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let article = $state<
  {
    html?: string;
    title?: string;
    byline?: string | null;
    error?: string;
    publisherRestriction?: string;
    blocked?: BlockedReaderAsset[];
  }
>();
let retry = $state(0);
let originalFailure = $state<
  { error: string; publisherRestriction?: string }
>();
let itemId = $derived(data.item.id);
let mode = $derived(data.assetMode);
let style = $derived(data.style);
let cleanUrl = $derived.by(() => {
  const query = new URLSearchParams(data.context);
  query.set("style", "reader");
  return `?${query}`;
});
let fallbackUrl = $derived(`${cleanUrl}&${originalFallbackParam}=1`);
let originalUrl = $derived(`/feeds/read/${itemId}/original?assets=${mode}`);
let failure = $derived(
  style === "original" ? originalFailure : article?.error ? article : undefined,
);
let liveRestriction = $derived(
  allowsLiveArticle(failure?.publisherRestriction)
    ? publisherCaptureNotice(failure?.publisherRestriction)
    : undefined,
);
let feedText = $derived(data.item.reader_text || data.item.summary);
let backLink: HTMLAnchorElement;
let previousLink = $state<HTMLAnchorElement>();
let nextLink = $state<HTMLAnchorElement>();
let originalLink: HTMLAnchorElement | undefined;
let stateButton: HTMLButtonElement | undefined;
let saveForLater = $state<HTMLButtonElement>();
let addToLibrary = $state<HTMLButtonElement>();
let saving = $state(false);
let mounted = $state(false);
let visible = $state(false);
let lastWarm = "";
let displayedView = $state("");
let viewKey = $derived(`${itemId}:${mode}:${style}`);
let slowOriginal = $state(false);
let frame = $state<HTMLIFrameElement>();
let loadedFrame = $state<HTMLIFrameElement>();
let modePicker = $state<HTMLDetailsElement>();
let openedItem = $state<string>();
let resume = $derived(data.resume);
let actionContext = $derived(data.context ? `&${data.context.slice(1)}` : "");
let date = $derived(
  new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeZone: data.timeZone,
  }),
);

function itemUrl(id: string) {
  return `/feeds/read/${id}${data.context}`;
}

function trackVisibility() {
  visible = document.visibilityState === "visible";
}

onMount(() => {
  mounted = true;
  trackVisibility();
});

let warmUrl = $derived.by(() => {
  if (displayedView !== viewKey || liveRestriction) return;
  const query = new URLSearchParams({ assets: mode, layout: style });
  for (const neighbor of [data.item.next_id, data.item.previous_id]) {
    if (neighbor) query.append("warm", neighbor);
  }
  if (query.has("warm")) return `/feeds/read/${itemId}/document?${query}`;
});

$effect(() => {
  const key = warmUrl;
  if (!visible || !key || key === lastWarm) return;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  async function warm(key: string, attempt: number) {
    try {
      const response = await fetch(key, {
        method: "POST",
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (response.ok) lastWarm = key;
      else if (response.status === 429 && attempt < 3) {
        timer = setTimeout(
          () => void warm(key, attempt + 1),
          1000 * 2 ** attempt,
        );
      }
    } catch {
      // Warming is opportunistic. Reading is still available if it fails.
    }
  }
  void warm(key, 0);
  return () => {
    controller.abort();
    clearTimeout(timer);
  };
});

function activate(element?: HTMLAnchorElement | HTMLButtonElement) {
  if (!element || (element instanceof HTMLButtonElement && element.disabled)) {
    return false;
  }
  element.click();
}

const shortcuts = {
  ...readerAssetShortcuts(() => modePicker),
  n: () => activate(nextLink),
  p: () => activate(previousLink),
  ArrowRight: () => activate(nextLink),
  ArrowLeft: () => activate(previousLink),
  o: () => activate(originalLink),
  m: () => activate(stateButton),
  l: () => switchReaderLayout(modePicker),
  [feedBookmarkKeys.queue]: () => !saving && activate(saveForLater),
  [feedBookmarkKeys.library]: () => !saving && activate(addToLibrary),
  Escape: () => {
    if (modePicker?.open) {
      modePicker.open = false;
      modePicker.querySelector<HTMLElement>("summary")?.focus();
    } else backLink.click();
  },
};

$effect(() => {
  originalUrl;
  retry;
  slowOriginal = false;
  originalFailure = undefined;
  if (!mounted || style !== "original") return;
  const current = viewKey;
  const timeout = window.setTimeout(() => {
    if (originalFailure || current !== viewKey) return;
    if (!frame || frame !== loadedFrame) {
      slowOriginal = true;
      displayedView = current;
      void goto(fallbackUrl, { replace: true });
    }
  }, 22_000);
  return () => window.clearTimeout(timeout);
});

function receiveOriginalMessage(event: MessageEvent) {
  if (
    !frame || event.source !== frame.contentWindow || event.origin !== "null"
  ) return;
  if (event.data?.type === originalFrameReadyEvent) {
    loadedFrame = frame;
    displayedView = viewKey;
    return;
  }
  if (
    event.data?.type !== feedFrameFailureEvent ||
    event.data.itemId !== itemId ||
    typeof event.data.error !== "string"
  ) return;
  displayedView = viewKey;
  originalFailure = {
    error: event.data.error,
    publisherRestriction: typeof event.data.publisherRestriction === "string"
      ? event.data.publisherRestriction
      : undefined,
  };
}

$effect(() => {
  const id = itemId;
  const assets = mode;
  retry;
  const continuing = resume || untrack(() => openedItem === id);
  if (continuing) openedItem = id;
  const layout = style;
  const current = viewKey;
  const query = new URLSearchParams({
    assets,
    layout,
    open: continuing ? "0" : "1",
  });
  const controller = new AbortController();
  article = undefined;
  if (layout === "original" && continuing) return;
  void (async () => {
    try {
      const response = await fetch(`/feeds/read/${id}/document?${query}`, {
        method: "POST",
        signal: controller.signal,
      });
      const result = await response.json();
      controller.signal.throwIfAborted();
      article = result;
      if (layout === "reader") displayedView = current;
      if (result.read) {
        openedItem = id;
        void invalidate("app:feeds");
      }
    } catch {
      if (!controller.signal.aborted) {
        article = { error: "Reader couldn’t load this article." };
        if (layout === "reader") displayedView = current;
      }
    }
  })();
  return () => controller.abort();
});
</script>

<svelte:head>
  <title>{article?.title || data.item.title} · Bookmarkable</title>
</svelte:head>
<svelte:window onmessage={receiveOriginalMessage} />
<svelte:document onvisibilitychange={trackVisibility} />

<div class:original-feed-reader={style === "original" && !originalFailure}>
<div class="reader-chrome" use:mobileReaderToolbar={style === "original" && !originalFailure ? frame : undefined}>
<nav class="reader-bar feed-reader-nav" aria-label="Feed reader navigation">
  <a class="reader-back" href={data.back} bind:this={backLink}
    data-sveltekit-reload aria-keyshortcuts="Escape">
    <Icon name="arrow-left" size={18} /> Back to Feeds
  </a>
  <div class="reader-actions">
    <ReaderAssetsPicker action={`?/readerAssets${actionContext}${openedItem === itemId ? "&resume=1" : ""}`} {mode}
      filtering={data.trackerFiltering} showMode bind:element={modePicker}
      layout={{ current: style, action: mode !== "private" ? `?/style${actionContext}` : undefined }} />
    {#if data.item.previous_id}
      <a class="button icon-only" href={itemUrl(data.item.previous_id)} title="Previous" aria-label="Previous" aria-keyshortcuts="P ArrowLeft" bind:this={previousLink}>
        <span class="reader-chevron previous" aria-hidden="true"></span>
      </a>
    {/if}
    {#if data.item.next_id}
      <a class="button icon-only" href={itemUrl(data.item.next_id)} title="Next unread" aria-label="Next unread" aria-keyshortcuts="N ArrowRight" bind:this={nextLink}>
        <span class="reader-chevron" aria-hidden="true"></span>
      </a>
    {/if}
    <ShortcutHelp actions={shortcuts} feedReader mobilePalette {frame} />
  </div>
</nav>

{#if style === "original" && !originalFailure}
  <div class="feed-original-actions">
    {@render articleActions()}
    {@render feedback()}
  </div>
{/if}
</div>

{#if style === "original" && !originalFailure}
  <main class="original-page">
    <h1 class="visually-hidden">{data.item.title}</h1>
    {#if !frame || loadedFrame !== frame}
      <div class="reader-asset-loading">
        {#if slowOriginal}
          <span role="status">Original layout timed out.</span>
        {:else}
          <span class="reader-asset-spinner" aria-hidden="true"></span>
          <span role="status">Preparing original layout…</span>
        {/if}
        {#if slowOriginal}<a class="button quiet" href={data.item.url} target="_blank" rel="noreferrer">Open original</a>{/if}
        <a class="button quiet" href={cleanUrl}>Open Reader view</a>
      </div>
    {/if}
    {#if mounted && !slowOriginal}
    {#key `${originalUrl}:${retry}`}
      <iframe bind:this={frame} src={originalUrl} title={`Original layout for ${data.item.title}`}
        sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer"></iframe>
    {/key}
    {/if}
  </main>
{:else}
<main class="reader">
  <header class="reader-heading">
    <p class="bookmark-meta">
      <span>{data.item.feed_title || new URL(data.item.feed_url).hostname}</span>
      <span aria-hidden="true">·</span>
      <time datetime={data.item.displayed_at.toISOString()}>{date.format(data.item.displayed_at)}</time>
    </p>
    <h1>{article?.title || data.item.title}</h1>
    {#if article?.byline}<p>{article.byline}</p>{/if}
    {#if data.originalFallback}
      <p class="status" role="status">Original layout couldn’t load. Showing Reader view.</p>
    {/if}
    {@render articleActions()}
    {@render feedback()}
  </header>

  {#if article?.blocked?.length}<ReaderAssetNotice blocked={article.blocked} />{/if}
  {#if article?.html}
    <article class="article-body">{@html article.html}</article>
  {:else if liveRestriction}
    <LiveArticle endpoint={`/feeds/read/${itemId}/live`} originalUrl={data.item.url}
      heading={data.item.title} restriction={liveRestriction} fallback={feedExcerpt} />
  {:else if failure}
    {@const restriction = publisherCaptureNotice(failure.publisherRestriction)}
    {#if restriction}
      <div role="status"><PublisherCaptureNotice notice={restriction} /></div>
    {:else}
      <p class="status" role="status">{failure.error}</p>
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
<div class="utility-nav feed-reader-actions">
      <a class="button quiet" href={data.item.url} target="_blank" rel="noreferrer" bind:this={originalLink} aria-keyshortcuts="O">
        <Icon name="external" size={14} /> Open original
      </a>
      {#if data.item.bookmark_id}
        <a class="button quiet" href={readerUrl(data.item.bookmark_id, "/")} data-sveltekit-reload>
          {data.item.bookmark_trashed_at ? "In Trash" : data.item.bookmark_read_at ? "In Library" : "In Read later"}
        </a>
      {:else}
        <form method="POST" action={`?/save${actionContext}`} use:enhance={({ cancel }) => {
          if (saving) return cancel();
          saving = true;
          return async ({ update }) => {
            try {
              await update();
            } finally {
              saving = false;
            }
          };
        }}>
          <input type="hidden" name="item" value={data.item.id}>
          <button class="button quiet" name="destination" value="queue" bind:this={saveForLater}
            disabled={saving} aria-keyshortcuts={feedBookmarkKeys.queue.toUpperCase()}>Save to Read later</button>
          <button class="button quiet" name="destination" value="library" bind:this={addToLibrary}
            disabled={saving} aria-keyshortcuts={feedBookmarkKeys.library.toUpperCase()}>Add to Library</button>
        </form>
      {/if}
      <form method="POST" action={`?/mark${actionContext}`} use:enhance>
        <input type="hidden" name="item" value={data.item.id}>
        <button class="button quiet" name="state" value={data.item.read_at ? "unread" : "read"} disabled={!article && openedItem !== itemId} bind:this={stateButton} aria-keyshortcuts="M">
          {data.item.read_at ? "Mark unread" : "Mark read"}
        </button>
      </form>
    </div>
{/snippet}

{#snippet feedback()}
{#if form?.error}<p class="status failure" role="alert">{form.error}</p>
    {:else if form?.message}<p class="status"
  role="status">{form.message}</p>{/if}
{/snippet}

<style>
.original-feed-reader {
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
  height: 100dvh;
}
.feed-original-actions {
  padding: 4px clamp(12px, 3vw, 40px);
  border-bottom: 1px solid var(--line);
}
.feed-original-actions .feed-reader-actions {
  margin-top: 0;
}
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
