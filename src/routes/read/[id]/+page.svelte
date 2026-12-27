<script lang="ts">
import YouTubeReader from "#lib/YouTubeReader.svelte";
import ConfirmationActions from "#lib/ConfirmationActions.svelte";
import { fromAction } from "svelte/attachments";
import { enhance, type SubmitFunction } from "$app/forms";
import { afterNavigate, beforeNavigate, goto, invalidate } from "$app/navigation";
import { onMount, tick } from "svelte";
import BookmarkLabels from "#lib/BookmarkLabels.svelte";
import { collectionChoices } from "#lib/collections.ts";
import BookmarkActions from "#lib/BookmarkActions.svelte";
import BookmarkStar from "#lib/BookmarkStar.svelte";
import {
  bookmarkStarKey,
  bookmarkTrashKey,
  moveBookmarkToTrash,
  privateCopyKey,
} from "#lib/shortcuts.ts";
import ChoicePicker from "#lib/ChoicePicker.svelte";
import ReaderAssetsPicker from "#lib/ReaderAssetsPicker.svelte";
import ReaderTop from "#lib/ReaderTop.svelte";
import ReaderNeighbors from "#lib/ReaderNeighbors.svelte";
import { readListReturn, writeListReturn } from "#lib/library-return.ts";
import { readerSwipe, type ReaderSwipeDirection } from "#lib/reader-swipe.ts";
import { animateReaderNeighbors } from "#lib/reader-navigation-transition.ts";
import { readerAssetShortcuts } from "#lib/reader-assets.ts";
import TagInput from "#lib/TagInput.svelte";
import ThemePicker from "#lib/ThemePicker.svelte";
import ShortcutHelp from "#lib/ShortcutHelp.svelte";
import ShortcutHelpControls from "#lib/ShortcutHelpControls.svelte";
import FeedTimestamp from "#lib/FeedTimestamp.svelte";
import Icon from "#lib/Icon.svelte";
import ReaderAssetNotice from "#lib/ReaderAssetNotice.svelte";
import PublisherCaptureNotice from "#lib/PublisherCaptureNotice.svelte";
import { type LiveArticle, liveReaderCache } from "#lib/live-reader-cache.ts";
import {
  allowsLiveArticle,
  publisherCaptureNotice,
  publisherLiveNotice,
} from "#lib/publisher-capture-notice.ts";
import { dismissiblePopup } from "#lib/popup-dismissal.ts";
import { mobileReaderToolbar, readerToolbarRestored } from "#lib/mobile-reader-toolbar.ts";
import {
  type LiveHighlight,
  liveHighlightInput,
  passageNoteInput,
  type ReaderHighlight,
  readerHighlightInput,
} from "#lib/bookmark-input.ts";
import {
  passageEdge,
  passagePopoverPosition,
  passageRange,
  passageRangeContainsPoint,
  selectedPassage,
} from "#lib/passage-range.ts";
import { bookmarkTitle } from "#lib/bookmark-title.ts";
import {
  liveProgressVersion,
  postReadingPosition,
  progressPercent,
  type ReadingObservation,
  readingOffset,
  restoredOffset,
  scrolledToEnd,
} from "#lib/reading-progress.ts";
import { readerProgressCookie, type ReaderStyle } from "#lib/reader-style.ts";
import { originalDirectParam } from "#lib/reader-assets.ts";
import { libraryReturnFilters, libraryUrl } from "#lib/library-url.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let bookmark = $derived(data.bookmark);
const destinations = $derived(collectionChoices(data.collections));
const currentCollection = $derived(
  data.collections.find((item) => item.id === bookmark.collection_id),
);
let destination = $derived(
  (form && "collection" in form && typeof form.collection === "string"
    ? form.collection
    : undefined) ??
    bookmark.collection_id ??
    "",
);
let article = $derived(data.article);
let liveEndpoint = $derived(data.liveArticle ? `/read/${bookmark.id}/live` : null);
let liveResult = $state<{ endpoint: string; article: LiveArticle }>();
let liveArticle = $derived(liveResult?.endpoint === liveEndpoint ? liveResult?.article : undefined);
let liveNotice = $derived(
  publisherCaptureNotice(liveArticle?.restriction ?? liveArticle?.publisherRestriction),
);
let liveArchiveNotice = $derived(publisherLiveNotice(liveArticle?.restriction));
let liveRetry = $state(0);
let feedFallback = $state<{ id: string; code?: string }>();
let feedFailure = $derived(
  data.feedFailure ??
    (feedFallback?.id === bookmark.id && !bookmark.latest_version ? feedFallback.code : undefined),
);
let feedRestriction = $derived(publisherCaptureNotice(feedFailure));
let canLoadArticle = $derived(
  feedFailure !== "publisher_no_transform" &&
    (!feedRestriction || allowsLiveArticle(feedFailure)) &&
    (!bookmark.trashed_at || Boolean(bookmark.latest_version)),
);

function showFeedFallback(code?: string) {
  feedFallback = { id: bookmark.id, code };
  void goto(sourceUrl("feed"), { replace: true });
}
let livePrevious = $derived(data.previousLive);
let liveNext = $derived(data.nextLive);
const liveCache = liveReaderCache();
const liveFailure = "The live article couldn’t be loaded.";
let displayTitle = $derived(
  bookmarkTitle(
    data.historical
      ? article.title
      : bookmark.title_override || liveArticle?.title || bookmark.title,
    bookmark.url,
  ),
);
let articleHtml = $derived(article.article_html ?? liveArticle?.html);
let displayByline = $derived(article.byline ?? liveArticle?.byline);
let articleLanguage = $derived(article.metadata?.language ?? liveArticle?.language);

onMount(() => () => liveCache.retain([]));

$effect(() => {
  liveCache.retain([liveEndpoint, liveNext, livePrevious]);
});

$effect(() => {
  const endpoint = liveEndpoint;
  liveRetry;
  liveResult = undefined;
  if (!endpoint) return;
  let active = true;
  void liveCache
    .load(endpoint)
    .then((article) => {
      if (!active || endpoint !== liveEndpoint) return;
      if (
        data.fallbackToFeed &&
        (article.restriction || article.publisherRestriction || article.error)
      ) {
        showFeedFallback(article.restriction ?? article.publisherRestriction);
        return;
      }
      liveResult = { endpoint, article };
      // Only the displayed article qualifies, including one warmed as a neighbor.
      if (
        (bookmark.auto_copy_on_open || bookmark.capture_state === "pending") &&
        article.html &&
        !article.restriction &&
        !article.publisherRestriction
      ) {
        void fetch(`/read/${bookmark.id}/capture`, {
          method: "POST",
          keepalive: true,
        }).catch(() => {
          // Keep reading live if the request cannot reach Bookmarkable.
        });
      }
    })
    .catch(() => {
      if (!active) return;
      if (data.fallbackToFeed) showFeedFallback();
      else liveResult = { endpoint, article: { error: liveFailure } };
    });
  return () => {
    active = false;
  };
});

$effect(() => {
  for (const neighbor of [liveNext, livePrevious]) {
    if (neighbor) void liveCache.warm(neighbor).catch(() => undefined);
  }
});
let originalView = $derived(
  (article.has_original ||
    (data.liveOriginal && !liveArticle?.pdf && liveArticle?.hasOriginalLayout !== false)) &&
    data.style === "original" &&
    !data.comparison,
);
animateReaderNeighbors(() => {
  if (
    !data.privateReader ||
    !data.privateNeighborLayout ||
    data.comparison ||
    !article.article_html
  )
    return;
  return {
    previous: data.previousLive ? null : data.previousArticle,
    next: data.nextLive ? null : data.nextArticle,
  };
});
let frameKey = $derived(
  `${bookmark.id}:${data.selected}:${data.assetMode}:${data.originalDirect ?? ""}`,
);
let missingAssetsFrame = $state<HTMLIFrameElement>();
let loadedFrame = $state<HTMLIFrameElement>();
let originalLiveNotice = $state<ReturnType<typeof publisherLiveNotice>>();
let slowFrame = $state<HTMLIFrameElement>();
let originalSrc = $derived(
  data.liveOriginal
    ? `/read/${bookmark.id}/original`
    : `/read/${bookmark.id}/original?version=${data.selected}${
        data.originalDirect ? `&${originalDirectParam}=${data.originalDirect}` : ""
      }`,
);
function sourceUrl(source: "article" | "feed") {
  const params = readerParams({ version: null, compare: null });
  params.set("source", source);
  return `?${params}`;
}
let viewParams = $derived(readerParams());
let older = $derived(
  data.versions.find(({ version }) => data.selected !== null && version < data.selected),
);
const date = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const dateTime = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});
const number = new Intl.NumberFormat("en");

function formatPublicationDay(value: string | undefined) {
  return value && date.format(new Date(`${value}T00:00:00Z`));
}

let articleFacts = $derived([
  ["Publisher", article.metadata?.publisher],
  ["Byline", article.byline],
  ["Published", formatPublicationDay(article.metadata?.publishedOn)],
  ["Publisher updated", formatPublicationDay(article.metadata?.updatedOn)],
  ["Section", article.metadata?.section],
  ["Language", article.metadata?.language],
  ["Saved text", data.wordCount ? `About ${number.format(data.wordCount)} words` : null],
  ["Captured", article.captured_at ? `${dateTime.format(article.captured_at)} UTC` : null],
  ["Source", bookmark.url],
  [
    "Captured from",
    article.metadata?.capturedUrl !== bookmark.url ? article.metadata?.capturedUrl : null,
  ],
  [
    "Canonical URL",
    article.metadata?.canonicalUrl !== bookmark.url &&
    article.metadata?.canonicalUrl !== article.metadata?.capturedUrl
      ? article.metadata?.canonicalUrl
      : null,
  ],
]);

let versionOptions = $derived(
  data.versions.map((entry) => ({
    value:
      entry.version === bookmark.latest_version && !data.comparison ? "" : String(entry.version),
    label: `${entry.version === bookmark.latest_version ? "Latest · " : ""}v${entry.version}${
      entry.captured_at ? ` · ${dateTime.format(entry.captured_at)} UTC` : " · Original capture"
    }`,
  })),
);
let comparisonOptions = $derived(
  data.versions
    .filter(({ version }) => version < (data.selected ?? 0))
    .map(({ version }) => ({ value: String(version), label: `v${version}` })),
);

function readerParams({
  version = data.historical || data.comparison ? data.selected : null,
  compare = data.comparison?.previous ?? null,
  privateView = data.privateView,
}: {
  version?: number | null;
  compare?: number | null;
  privateView?: boolean;
} = {}) {
  const params = new URLSearchParams({ from: data.back });
  if (data.feedItem) params.set("source", "feed");
  else if (data.hasFeedItem && !data.fallbackToFeed) params.set("source", "article");
  if (privateView) params.set("assets", "private");
  if (version !== null) params.set("version", String(version));
  if (compare !== null) params.set("compare", String(compare));
  return params;
}
let savingOffline = $state(false);
let offlineMessage = $state("");

async function downloadOffline(layout: ReaderStyle) {
  if (!data.selected || savingOffline) return;
  const version = data.selected;
  const id = bookmark.id;
  const title = displayTitle;
  savingOffline = true;
  offlineMessage = "Preparing offline copy…";
  try {
    const response = await fetch(`/read/${id}/offline?version=${version}&layout=${layout}`, {
      method: "POST",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      throw new Error(result?.message ?? "Could not prepare an offline copy.");
    }
    const object = URL.createObjectURL(await response.blob());
    const anchor = document.createElement("a");
    anchor.href = object;
    anchor.download = `${title
      .replace(/[\\/:*?"<>|]/g, "-")
      .slice(0, 100)}-v${version}-${layout}.html`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(object), 30_000);
    offlineMessage = "Offline copy ready to download.";
  } catch (error) {
    offlineMessage = error instanceof Error ? error.message : "Could not prepare an offline copy.";
  } finally {
    savingOffline = false;
  }
}

let passageRoot: HTMLDivElement | undefined = $state();
let selection = $state<ReaderHighlight | LiveHighlight | null>(null);
let selectionAnchor = $state<{ x: number; y: number; below: boolean }>();
let selectingWithPointer = $state(false);
let paintedPassages: { id: string; range: Range }[] = [];
let passageAnchor = $state<{ id: string; x: number; y: number; link?: string }>();
let passagePopover = $state<HTMLElement>();
let activePassage = $derived(data.highlights.find(({ id }) => id === passageAnchor?.id));
let passageBusy = $state(false);
let passageMessage = $state("");
let editingPassage = $state<string | null>(null);
let passageNote = $state("");
let passagesOpen = $state(false);
let passagesMenu = $state<HTMLDetailsElement>();
let toolsMenu: HTMLDetailsElement;

$effect(() => {
  if (!passageMessage) return;
  const timer = window.setTimeout(() => (passageMessage = ""), 3500);
  return () => window.clearTimeout(timer);
});

function positionSelection(pointer?: PointerEvent) {
  const current = window.getSelection();
  if (!selection || !current?.rangeCount || current.isCollapsed) {
    selectionAnchor = undefined;
    return;
  }
  const range = current.getRangeAt(0);
  const atStart =
    current.focusNode === range.startContainer && current.focusOffset === range.startOffset;
  const rect = passageEdge(range, atStart);
  const x = pointer?.clientX ?? (atStart ? rect?.left : rect?.right);
  const y = pointer?.clientY ?? rect?.top;
  const toolbar = readerLayout.querySelector(".reader-bar")?.getBoundingClientRect().bottom ?? 0;
  selectionAnchor =
    x === undefined || y === undefined || y < toolbar || y > window.innerHeight
      ? undefined
      : { x, y, below: y < toolbar + 44 };
}

function readSelection(pointer?: PointerEvent) {
  const version = data.selected;
  const revision = data.privateReader ? liveArticle?.revision : undefined;
  if (!passageRoot || (!version && !revision) || bookmark.trashed_at) {
    selection = null;
    selectionAnchor = undefined;
    return;
  }
  const passage = selectedPassage(passageRoot, window.getSelection());
  if (
    !pointer &&
    selection &&
    passage &&
    selectionMatchesView(selection) &&
    selection.start === passage.start &&
    selection.end === passage.end &&
    selection.quote === passage.quote
  )
    return;
  selection =
    passage && version
      ? { ...passage, version }
      : passage && revision
        ? { ...passage, revision }
        : null;
  positionSelection(pointer);
}

function selectionMatchesView(selection: ReaderHighlight | LiveHighlight) {
  return "version" in selection
    ? selection.version === data.selected
    : data.privateReader && selection.revision === liveArticle?.revision;
}

function passageMatchesView(passage: (typeof data.highlights)[number]) {
  return data.selected !== null
    ? passage.version === data.selected
    : Boolean(liveArticle?.revision && passage.live_revision === liveArticle.revision);
}

function closePassagePopover(restoreFocus = false) {
  if (!passageAnchor) return;
  passageAnchor = undefined;
  editingPassage = null;
  if (restoreFocus) passageRoot?.focus({ preventScroll: true });
}

function clickPassage(event: MouseEvent) {
  if (
    event.defaultPrevented ||
    event.detail !== 1 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    !(event.target instanceof Element) ||
    !passageRoot?.contains(event.target) ||
    event.target.closest("button, input, select, textarea, summary") ||
    window.getSelection()?.isCollapsed === false
  )
    return;
  const { clientX: x, clientY: y } = event;
  const match = paintedPassages.findLast(({ range }) => passageRangeContainsPoint(range, x, y));
  if (!match) return;
  const link = event.target.closest<HTMLAnchorElement>("a[href]");
  if (link && link.protocol !== "https:" && link.protocol !== "http:") return;
  event.preventDefault();
  closeReaderPopovers();
  editingPassage = null;
  passageAnchor = { id: match.id, x, y, link: link?.href };
  void tick().then(() => passagePopover?.focus({ preventScroll: true }));
}

$effect(() => {
  const anchor = passageAnchor;
  const popup = passagePopover;
  if (!anchor || !popup) return;
  const position = () => {
    const { x, y } = passagePopoverPosition(
      anchor,
      popup.offsetWidth,
      popup.offsetHeight,
      document.documentElement.clientWidth,
      window.innerHeight,
    );
    popup.style.left = `${x}px`;
    popup.style.top = `${y}px`;
  };
  position();
  const resize = new ResizeObserver(position);
  resize.observe(popup);
  window.addEventListener("resize", position);
  return () => {
    resize.disconnect();
    window.removeEventListener("resize", position);
  };
});

async function editPassageNote(id: string, note: string, inputId: string) {
  editingPassage = id;
  passageNote = note;
  await tick();
  document.getElementById(inputId)?.focus({
    preventScroll: passageAnchor?.id === id,
  });
}

$effect(() => {
  const root = passageRoot;
  paintedPassages = [];
  if (!root || !articleHtml) return;
  root.addEventListener("click", clickPassage);
  const highlights = data.highlights;
  const canPaint = typeof Highlight !== "undefined" && CSS.highlights;
  const paint = canPaint ? new Highlight() : undefined;
  if (paint) paint.type = "highlight";
  const active = canPaint ? new Highlight() : undefined;
  if (active) active.priority = 1;
  for (const passage of highlights) {
    if (
      !passageMatchesView(passage) ||
      passage.start_offset === null ||
      passage.end_offset === null
    )
      continue;
    const range = passageRange(root, passage.start_offset, passage.end_offset, passage.quote);
    if (range) {
      paint?.add(range);
      if (passage.id === data.passageId) active?.add(range);
      if (paint) paintedPassages.push({ id: passage.id, range });
    }
  }
  if (paint && active) {
    CSS.highlights.set("bookmarkable-passages", paint);
    CSS.highlights.set("bookmarkable-active-passage", active);
  }
  return () => {
    root.removeEventListener("click", clickPassage);
    paintedPassages = [];
    CSS.highlights?.delete("bookmarkable-passages");
    CSS.highlights?.delete("bookmarkable-active-passage");
  };
});

async function updatePassage(change: { remove: string } | { note: string } | null = null) {
  if (passageBusy) return;
  const input =
    change && "note" in change
      ? passageNoteInput.safeParse({ note: passageNote })
      : change
        ? null
        : selection && "revision" in selection
          ? liveHighlightInput.safeParse(selection)
          : readerHighlightInput.safeParse(selection);
  if (input?.error) {
    passageMessage = input.error.issues[0].message;
    return;
  }
  const id = bookmark.id;
  const highlightId = change && ("note" in change ? change.note : change.remove);
  const endpoint = `/read/${id}/highlights${highlightId ? `?id=${highlightId}` : ""}`;
  const method = !change ? "POST" : "note" in change ? "PATCH" : "DELETE";
  passageBusy = true;
  passageMessage = "";
  try {
    const response = await fetch(endpoint, {
      method,
      ...(input?.success
        ? {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(input.data),
          }
        : {}),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      throw new Error(result?.error ?? "Could not update the passage.");
    }
    if (bookmark.id === id) {
      if (method === "POST") {
        window.getSelection()?.removeAllRanges();
        passageMessage = "Passage highlighted.";
      } else if (method === "PATCH") {
        editingPassage = null;
        passageMessage = "Note saved.";
        if (passageAnchor?.id === highlightId) passagePopover?.focus();
      } else {
        passageMessage = "Passage removed.";
        if (passageAnchor?.id === highlightId) closePassagePopover(true);
      }
    }
    await invalidate("app:reader");
  } catch (error) {
    if (bookmark.id === id) {
      passageMessage = error instanceof Error ? error.message : "Could not update the passage.";
    }
  } finally {
    passageBusy = false;
  }
}

afterNavigate(({ from, to }) => {
  if (from?.url.href !== to?.url.href) {
    selection = null;
    selectionAnchor = undefined;
    selectingWithPointer = false;
    closePassagePopover();
    passageMessage = "";
    editingPassage = null;
    passagesOpen = data.showPassages;
    if (passagesOpen) {
      toolsOpen = false;
      layoutMenuOpen = false;
    }
  }
});

function highlightVersion(version: number, passageId?: string) {
  const params = new URLSearchParams({
    from: data.back,
    assets: "private",
    version: String(version),
  });
  if (passageId) params.set("passage", passageId);
  return `?${params}`;
}

function originalPassageLink(quote: string) {
  const url = new URL(bookmark.url);
  const text = quote.trim().replace(/\s+/gu, " ");
  const encoded = encodeURIComponent(text.toWellFormed()).replaceAll("-", "%2D");
  const hash = url.hash.split(":~:")[0];
  url.hash = `${hash}:~:text=${encoded}`;
  return url.href;
}

function scrollToPassage(id: string) {
  const root = passageRoot;
  const passage = data.highlights.find((passage) => passage.id === id);
  if (
    !root ||
    !passage ||
    !passageMatchesView(passage) ||
    passage.start_offset === null ||
    passage.end_offset === null
  )
    return false;
  const range = passageRange(root, passage.start_offset, passage.end_offset, passage.quote);
  const rect = range?.getClientRects()[0];
  if (!rect) return false;
  passagesOpen = false;
  root.focus({ preventScroll: true });
  const toolbar = readerLayout.querySelector(".reader-bar");
  window.scrollTo({
    top: window.scrollY + rect.top - (toolbar?.getBoundingClientRect().bottom ?? 0) - 32,
    behavior: "instant",
  });
  return true;
}

let layout = $derived<ReaderStyle>(originalView ? "original" : "reader");
let progressVersion = $derived(
  !data.comparison && !bookmark.trashed_at && (originalView || articleHtml)
    ? (data.selected ?? (originalView ? null : liveProgressVersion))
    : null,
);
let autoReadVersion = $derived(
  !originalView && !data.historical && !bookmark.read_at ? progressVersion : null,
);
let frame: HTMLIFrameElement | undefined = $state();
$effect(() => {
  const current = frame;
  if (!current || loadedFrame === current) return;
  // Give the proxy its asset budget before changing the loading message.
  const timer = setTimeout(() => (slowFrame = current), 10_000);
  return () => clearTimeout(timer);
});
let frameReady = false;
let positionReady = false;
let pendingPosition: ReadingObservation | undefined;
let lastObservation = 0;
let positionTimer: ReturnType<typeof setTimeout> | undefined;
let lastPosition = -1;
let percentage = $state(0);
let pastReaderStart = $state(false);
let progressOverride = $state<boolean>();
let showProgress = $derived(progressOverride ?? data.showProgress);
let minutesLeft = $derived(
  data.estimatedMinutes == null
    ? null
    : Math.ceil((data.estimatedMinutes * (100 - percentage)) / 100),
);

function flushPosition(queueReturn?: Promise<void>) {
  clearTimeout(positionTimer);
  const position = pendingPosition;
  pendingPosition = undefined;
  if (!position) return;
  void postReadingPosition(position, queueReturn)
    .then((saved) => {
      if (saved && queueReturn) return invalidate("app:library");
    })
    .catch(() => {});
}

function measurePosition(offset: number, extent: number, save = false) {
  offset = Math.min(offset, extent);
  percentage = progressPercent(offset, extent);
  pastReaderStart = offset > 80;
  if (!save || !data.trackPosition || progressVersion === null || lastPosition === offset) return;
  lastPosition = offset;
  lastObservation = Math.max(
    lastObservation + 1,
    Math.round((performance.timeOrigin + performance.now()) * 1000),
  );
  pendingPosition = {
    id: bookmark.id,
    from: data.back,
    version: progressVersion,
    layout,
    offset,
    extent,
    observedAt: lastObservation,
  };
  clearTimeout(positionTimer);
  positionTimer = setTimeout(() => flushPosition(), 400);
}

function windowExtent() {
  const root = document.documentElement;
  return Math.max(0, root.scrollHeight - window.innerHeight);
}

function requestFramePosition() {
  frameReady = false;
  frame?.contentWindow?.postMessage({ type: "bookmarkable-measure" }, "*");
}

function originalLoaded() {
  // A load event can also mean the frame loaded an error page.
  if (loadedFrame !== frame) requestFramePosition();
}

function framePosition(event: MessageEvent) {
  if (
    !originalView ||
    !frame?.contentWindow ||
    event.source !== frame.contentWindow ||
    event.origin !== "null" ||
    event.data?.type !== "bookmarkable-position"
  )
    return;
  const extent = readingOffset(event.data.extent);
  const offset = readingOffset(event.data.offset);
  if (extent === null || offset === null) return;
  if (event.data.kind === "initial") {
    loadedFrame = frame;
    originalLiveNotice = publisherLiveNotice(
      typeof event.data.archiveRestriction === "string" ? event.data.archiveRestriction : undefined,
    );
    if (data.fallbackToFeed && originalLiveNotice) {
      showFeedFallback(event.data.archiveRestriction);
      return;
    }
    missingAssetsFrame = event.data.missingAssets === true ? frame : undefined;
    const target = restoredOffset(data.resumePosition, extent);
    lastPosition = target;
    frame.contentWindow.postMessage(
      {
        type: "bookmarkable-restore",
        offset: target,
      },
      "*",
    );
    return;
  }
  if (event.data.kind === "restored") {
    frameReady = true;
    lastPosition = Math.min(offset, extent);
  }
  if (frameReady) measurePosition(offset, extent, event.data.kind === "scroll");
}

function toggleReadingProgress(enabled: boolean) {
  const preference = enabled ? "on" : "off";
  progressOverride = enabled;
  // biome-ignore lint/suspicious/noDocumentCookie: The server reads this UI preference before rendering.
  document.cookie = `${readerProgressCookie}=${preference}; path=/; max-age=31536000; SameSite=Lax${
    location.protocol === "https:" ? "; Secure" : ""
  }`;
  try {
    localStorage.setItem(readerProgressCookie, preference);
  } catch {
    // The display preference still works on this page.
  }
}

const autoReadKey = "bookmarkable-auto-read";
let autoRead = $state(false);
let completionMessage = $state("");
let previousScroll = 0;
let userScrollUntil = 0;

onMount(() => {
  try {
    autoRead = localStorage.getItem(autoReadKey) === "on";
  } catch {
    // The reading preferences still work on the current page.
  }
  const resize = new ResizeObserver(() => {
    if (!originalView && positionReady) {
      measurePosition(Math.max(0, Math.round(window.scrollY)), windowExtent());
    }
  });
  resize.observe(readerLayout);
  return () => resize.disconnect();
});

function syncReadingPreference(event: StorageEvent) {
  if (event.key === autoReadKey || event.key === null) {
    autoRead = event.newValue === "on";
  }
  if (event.key === readerProgressCookie) {
    progressOverride = event.newValue !== "off";
  }
}

function toggleAutoRead(enabled: boolean) {
  autoRead = enabled;
  userScrollUntil = 0;
  try {
    localStorage.setItem(autoReadKey, enabled ? "on" : "off");
  } catch {
    // The reading preference still works on the current page.
  }
}

function observeScrollIntent(event: Event) {
  if (!event.isTrusted || !autoRead || !autoReadVersion) return;
  const target = event.target;
  if (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.closest("input, textarea, select, dialog, .reader-popover"))
  )
    return;
  userScrollUntil = performance.now() + 1800;
}

function readerKeydown(event: KeyboardEvent) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    !["ArrowDown", "PageDown", "End", " "].includes(event.key) ||
    (event.key === " " && (event.shiftKey || event.target instanceof HTMLButtonElement))
  )
    return;
  observeScrollIntent(event);
}

function readerScrolled() {
  if (selection && !selectingWithPointer) positionSelection();
  if (originalView || !positionReady) return;
  measurePosition(Math.max(0, Math.round(window.scrollY)), windowExtent(), true);
  const previous = previousScroll;
  previousScroll = window.scrollY;
  const version = autoReadVersion;
  if (
    !autoRead ||
    !version ||
    changingState ||
    performance.now() > userScrollUntil ||
    document.querySelector("dialog[open]") ||
    !scrolledToEnd(
      previous,
      previousScroll,
      window.innerHeight,
      document.documentElement.scrollHeight,
    )
  )
    return;
  userScrollUntil = 0;
  void markFinished(bookmark.id, version);
}

async function markFinished(id: string, version: number) {
  changingState = true;
  try {
    const response = await fetch(`/read/${id}/complete`, {
      method: "POST",
      body: new URLSearchParams({ version: String(version) }),
      keepalive: true,
    });
    if (response.ok) {
      if (id === bookmark.id) completionMessage = "Marked read.";
      await invalidate("app:reader");
    }
  } catch {
    // The bookmark can still be marked read from the toolbar.
  } finally {
    changingState = false;
  }
}

beforeNavigate(({ complete, to, willUnload }) => {
  userScrollUntil = 0;
  if (to?.route.id !== "/read/[id]") liveCache.retain([liveEndpoint]);
  flushPosition(!willUnload && to?.url.pathname === "/read-later" ? complete : undefined);
  positionReady = false;
  frameReady = false;
});
let lastReaderView = "";
let positionNavigation = $state(0);
const positionView = $derived(
  `${bookmark.id}:${data.selected}:${data.comparison?.previous ?? ""}:${originalView}:${Boolean(data.feedItem)}`,
);
const positionDocumentReady = $derived(
  originalView || !liveEndpoint || Boolean(liveArticle?.html && passageRoot),
);
afterNavigate(() => positionNavigation++);

$effect(() => {
  const navigation = positionNavigation;
  const view = positionView;
  positionReady = false;
  if (!navigation || !positionDocumentReady) return;

  if (lastReaderView && lastReaderView !== view) {
    copyMenuOpen = false;
    toolsOpen = false;
    layoutMenuOpen = false;
    detailsOpen = false;
    completionMessage = "";
  }
  lastReaderView = view;
  percentage = 0;
  pastReaderStart = false;
  let active = true;
  void tick().then(() => {
    if (!active || navigation !== positionNavigation || view !== positionView) {
      return;
    }
    if (originalView) {
      // An existing frame can survive same-article history/navigation changes.
      requestFramePosition();
      return;
    }
    const extent = windowExtent();
    const offset = restoredOffset(data.resumePosition, extent);
    const passage = data.passageId;
    const jumped = passage && !data.comparison && scrollToPassage(passage);
    if (passage && !jumped) {
      passageMessage = "This passage is unavailable here.";
    }
    if (!jumped && data.resumePosition) {
      window.scrollTo({ top: offset, behavior: "instant" });
    }
    readerLayout.querySelector(".reader-chrome")?.dispatchEvent(new Event(readerToolbarRestored));
    previousScroll = Math.max(0, Math.round(window.scrollY));
    lastPosition = previousScroll;
    positionReady = true;
    measurePosition(previousScroll, extent);
  });
  return () => {
    active = false;
  };
});

let copyMenuOpen = $state(false);
let copyMenu = $state<HTMLDetailsElement>();
let saveCopyButton = $state<HTMLButtonElement>();
let changingCopy = $state(false);
const savedHighlights = $derived(data.highlights.filter(({ version }) => version !== null));
const savedNoteCount = $derived(savedHighlights.filter(({ note }) => note).length);

const copyAction: SubmitFunction = ({ cancel }) => {
  if (working || changingCopy) {
    cancel();
    return;
  }
  changingCopy = true;
  return async ({ result, update }) => {
    try {
      await update({ refreshAll: false });
      if (result.type === "success" || result.type === "failure") {
        await invalidate("app:reader");
      }
    } finally {
      changingCopy = false;
    }
  };
};

let working = $derived(
  !bookmark.trashed_at &&
    (bookmark.capture_state === "pending" || bookmark.capture_state === "fetching"),
);
$effect(() => {
  if (!working) return;
  // Event streams can be buffered. Keep a queued article's status current
  // until the capture settles even when live notifications arrive late.
  const timer = window.setInterval(() => {
    if (!document.hidden) void invalidate("app:reader");
  }, 2000);
  return () => window.clearInterval(timer);
});
const backLabels: Record<string, string> = {
  queue: "Read later",
  starred: "Starred",
  trash: "Trash",
};
let backLabel = $derived(
  data.back.startsWith("/feeds/reading")
    ? "Reading view"
    : data.back.startsWith("/feeds/read/")
      ? "Feed item"
      : data.back.startsWith("/feeds")
        ? "Feeds"
        : backLabels[libraryReturnFilters(data.back)?.view ?? "library"] || "Library",
);
let action = $derived(bookmark.read_at ? "Mark unread" : "Mark read");
let fromQueue = $derived(backLabel === "Read later" && !bookmark.read_at);
let tagOverride = $state<{ id: string; value: string } | undefined>();
let tagDraft = $derived(
  tagOverride?.id === bookmark.id
    ? tagOverride.value
    : form && "tags" in form
      ? (form.tags ?? bookmark.tags.join(", "))
      : bookmark.tags.join(", "),
);
let detailsOpen = $state(false);
let toolsOpen = $state(false);
let notice = $state<{ text: string; error: boolean }>();
let backLink = $state<HTMLAnchorElement>();
let originalLink: HTMLAnchorElement;
let stateButton = $state<HTMLButtonElement>();
let starButton = $state<HTMLButtonElement>();
let nextReadButton = $state<HTMLButtonElement>();
let layoutMenu = $state<HTMLDetailsElement>();
let layoutMenuOpen = $state(false);
let changingState = $state(false);
let readerLayout: HTMLDivElement;

function closeReaderPopovers() {
  closePassagePopover();
  copyMenuOpen = false;
  passagesOpen = false;
  toolsOpen = false;
  layoutMenuOpen = false;
}

function activate(button?: HTMLButtonElement) {
  if (!button || button.disabled) return false;
  button.click();
}

function browseArticle(href: string | null) {
  if (!href || changingState) return false;
  void goto(href);
  return true;
}

function swipeArticle(direction: ReaderSwipeDirection) {
  return browseArticle(direction === "next" ? data.nextArticle : data.previousArticle);
}

function rememberTrashReturn() {
  if (data.back.startsWith("/feeds")) return;
  const saved = readListReturn(sessionStorage, data.back);
  const id = bookmark.id;
  const neighborId = (href: string | null) =>
    href ? new URL(href, location.href).pathname.split("/").at(-1) : undefined;
  writeListReturn(sessionStorage, {
    path: data.back,
    offset: saved?.offset ?? 0,
    rowTop: saved?.rowTop ?? null,
    opened: id,
    order: saved?.order.includes(id)
      ? saved.order
      : [neighborId(data.previousArticle), id, neighborId(data.nextArticle)].filter(
          (item): item is string => Boolean(item),
        ),
    keyboard: true,
  });
}

function toggleReaderPopover(menu?: HTMLDetailsElement) {
  const summary = menu?.querySelector("summary");
  if (!summary) return false;
  summary.click();
  summary.focus();
}

function editTags() {
  if (bookmark.trashed_at) return false;
  closeReaderPopovers();
  toolsOpen = true;
  detailsOpen = true;
  void tick().then(() => document.getElementById("tags")?.focus());
}

const shortcuts = {
  ...readerAssetShortcuts(() => layoutMenu),
  m: () => activate(stateButton),
  n: () => browseArticle(data.nextArticle),
  p: () => browseArticle(data.previousArticle),
  ArrowRight: () => browseArticle(data.nextArticle),
  ArrowLeft: () => browseArticle(data.previousArticle),
  t: editTags,
  [bookmarkStarKey]: () => activate(starButton),
  [bookmarkTrashKey]: () => moveBookmarkToTrash(readerLayout, rememberTrashReturn),
  r: () => activate(nextReadButton),
  [privateCopyKey]: () => (copyMenu ? toggleReaderPopover(copyMenu) : activate(saveCopyButton)),
  h: () => toggleReaderPopover(passagesMenu),
  a: () => toggleReaderPopover(toolsMenu),
  o: () => originalLink.click(),
  Escape: () => backLink?.click(),
};
let shortcutHelp: ReturnType<typeof ShortcutHelp>;

$effect(() => {
  if (form?.error && "tags" in form) {
    toolsOpen = true;
    layoutMenuOpen = false;
    detailsOpen = true;
    notice = undefined;
    return;
  }
  const text = form?.error || form?.message || completionMessage;
  notice = text ? { text, error: Boolean(form?.error) } : undefined;
  if (!text) return;
  const timeout = setTimeout(() => {
    notice = undefined;
    completionMessage = "";
  }, 4200);
  return () => clearTimeout(timeout);
});
</script>

<svelte:window
  onscroll={() => {
    readerScrolled();
    if (!editingPassage) closePassagePopover();
  }}
  onmessage={framePosition}
  onwheel={(event) => {
    if (event.deltaY > 0 && !event.ctrlKey) observeScrollIntent(event);
  }}
  ontouchmove={observeScrollIntent}
  onkeydown={readerKeydown}
  onstorage={syncReadingPreference}
  onblur={() => {
    if (frame && document.activeElement === frame) closeReaderPopovers();
  }}
  onpointerdown={(event) => {
    if (event.target instanceof Node && !passagePopover?.contains(event.target))
      closePassagePopover();
    if (
      event.button === 0 &&
      event.pointerType === "mouse" &&
      event.target instanceof Node &&
      passageRoot?.contains(event.target)
    ) {
      selectingWithPointer = true;
    }
    if (event.clientX >= document.documentElement.clientWidth) observeScrollIntent(event);
  }}
  onpointerup={(event) => {
    if (!selectingWithPointer || event.button !== 0) return;
    selectingWithPointer = false;
    readSelection(event);
  }}
  onpointercancel={() => {
    selectingWithPointer = false;
  }}
  onresize={() => {
    if (selection) positionSelection();
  }}
  onpagehide={() => flushPosition()} />

<svelte:document
  onkeydown={(event) => {
    if (
      !passageAnchor ||
      event.key !== "Escape" ||
      event.defaultPrevented ||
      event.isComposing ||
      document.querySelector("dialog[open]")
    )
      return;
    event.preventDefault();
    closePassagePopover(true);
  }}
  onselectionchange={() => {
    if (!selectingWithPointer) readSelection();
  }} />

<svelte:head>
  <title>{data.feedItem?.title || displayTitle} · Bookmarkable</title>
</svelte:head>

<a class="skip-link" href="#article">Skip to article</a>
<div class={["reading-layout", { "original-view": originalView }]} bind:this={readerLayout}>
  <div
    class="reader-chrome"
    {@attach fromAction(mobileReaderToolbar, () => (originalView ? frame : undefined))}>
    <div class="reader-bar article-reader-bar">
      <a
        class="reader-back"
        href={data.back}
        bind:this={backLink}
        aria-label={`Back to ${backLabel}`}>
        <Icon name="arrow-left" size={18} />
        <span>{backLabel}</span>
      </a>
      <div class="reader-actions">
        <a
          class="button quiet icon-only"
          bind:this={originalLink}
          href={bookmark.url}
          target="_blank"
          rel="noreferrer"
          title="Open original"
          aria-label="Open original"
          aria-keyshortcuts="O">
          <Icon name="external" size={17} />
        </a>
        {#if data.hasFeedItem && !data.feedItem}
          <a
            class="button quiet feed-switch"
            href={sourceUrl("feed")}
            title="View saved feed item"
            aria-label="View saved feed item">
            <Icon name="rss" size={17} /><span class="reader-layout-label">Feed item</span>
          </a>
        {:else if data.feedItem && canLoadArticle}
          <a
            class="button quiet"
            href={sourceUrl("article")}
            title="View article"
            aria-label="View article">
            <Icon name="book" size={17} /><span class="reader-layout-label">Article</span>
          </a>
        {/if}
        {#if !data.youtubeVideo && !data.feedItem}
          <ReaderAssetsPicker
            action={`?/readerAssets&${viewParams}`}
            mode={originalView && !data.liveOriginal && data.originalDirect
              ? "direct"
              : data.assetMode}
            filtering={data.trackerFiltering}
            toolbar
            bind:element={layoutMenu}
            bind:open={layoutMenuOpen}
            onToggle={() => {
              copyMenuOpen = false;
              toolsOpen = false;
              passagesOpen = false;
            }} />
        {/if}
        {#if !bookmark.trashed_at && bookmark.latest_version}
          <details
            class="reader-popover"
            bind:this={copyMenu}
            bind:open={copyMenuOpen}
            {@attach fromAction(dismissiblePopup)}>
            <summary
              class="button quiet"
              title="Private copy saved"
              aria-label="Private copy saved"
              aria-keyshortcuts="C"
              onclick={() => {
                passagesOpen = false;
                layoutMenuOpen = false;
                toolsOpen = false;
              }}>
              <Icon name="bookmark" size={17} /><span class="private-copy-label"
                >Private copy saved</span
              >
            </summary>
            <div class="reader-tools-panel private-copy-panel">
              {#if !data.youtubeVideo}
                <form
                  method="POST"
                  action={`?/capture&${viewParams}`}
                  {@attach enhance(copyAction)}>
                  <button type="submit" class="button quiet" disabled={working || changingCopy}>
                    {working ? "Refreshing private copy…" : "Refresh private copy"}
                  </button>
                </form>
              {/if}
              <form
                method="POST"
                action={`?/deleteCopy&${viewParams}`}
                {@attach enhance(copyAction)}>
                <p>
                  Removing the private copy deletes all saved versions, saved feed text and their
                  reading positions.
                </p>
                {#if savedHighlights.length}
                  <p>
                    <strong
                      >{savedHighlights.length}
                      {savedHighlights.length === 1 ? "highlight" : "highlights"}{savedNoteCount
                        ? ` and ${savedNoteCount} ${savedNoteCount === 1 ? "passage note" : "passage notes"}`
                        : ""}
                      will be permanently deleted.</strong
                    >
                  </p>
                {/if}
                <p>
                  The bookmark, its notes, and passages saved from the live reader stay in your
                  library.
                </p>
                <input type="hidden" name="version" value={bookmark.latest_version}>
                <input type="hidden" name="highlights" value={savedHighlights.length}>
                <input type="hidden" name="notes" value={savedNoteCount}>
                <ConfirmationActions
                  label="Remove private copy"
                  name="confirm"
                  value="yes"
                  disabled={working || changingCopy} />
              </form>
            </div>
          </details>
        {:else if bookmark.latest_version}
          <span class="bookmark-meta">Private copy saved</span>
        {:else if bookmark.copy_blocked && !bookmark.trashed_at}
          <span class="bookmark-meta">Private copies disabled</span>
        {:else if data.liveArticle && liveArticle?.html && !liveNotice}
          <form method="POST" action={`?/capture&${viewParams}`} {@attach enhance(copyAction)}>
            <button
              type="submit"
              class="button quiet"
              bind:this={saveCopyButton}
              title="Save private copy"
              aria-label="Save private copy"
              aria-keyshortcuts="C"
              disabled={working || changingCopy}>
              <Icon name="bookmark-plus" size={17} /><span class="private-copy-label"
                >{working || changingCopy ? "Saving private copy…" : "Save private copy"}</span
              >
            </button>
          </form>
        {/if}
        {#if data.highlights.length ||
          article.has_reader ||
          (data.privateReader && liveArticle?.revision)}
          <details
            class="reader-popover"
            bind:this={passagesMenu}
            bind:open={passagesOpen}
            {@attach fromAction(dismissiblePopup)}>
            <summary
              class="button quiet passage-toggle"
              title="Passages"
              aria-label={`Passages (${data.highlights.length})`}
              aria-keyshortcuts="H"
              onclick={() => {
                copyMenuOpen = false;
                toolsOpen = false;
                layoutMenuOpen = false;
              }}>
              <Icon name="quote" size={16} />
              {#if data.highlights.length}
                <span>{data.highlights.length}</span>
              {/if}
            </summary>
            <div class="reader-tools-panel saved-passages">
              <h2>Passages</h2>
              {@render passages()}
            </div>
          </details>
        {/if}
        <details
          class="reader-tools reader-popover"
          bind:this={toolsMenu}
          bind:open={toolsOpen}
          {@attach fromAction(dismissiblePopup)}>
          <summary
            class="button icon-only"
            title="Article options"
            aria-label="Article options"
            aria-keyshortcuts="A"
            onclick={() => {
              copyMenuOpen = false;
              passagesOpen = false;
              layoutMenuOpen = false;
            }}>
            <Icon name="more" size={18} />
          </summary>
          <div class="reader-tools-panel">
            {#if data.hasFeedItem && !data.feedItem}
              <a
                class="button quiet reader-tools-link compact-feed-switch"
                href={sourceUrl("feed")}>
                <Icon name="rss" size={16} /> View saved feed item
              </a>
            {/if}
            <a class="button quiet reader-tools-link" href={libraryUrl({ view: "queue" })}>
              <Icon name="clock" size={16} /> Read later
              <span class="unread-badge"
                >{data.unread}<span class="visually-hidden"> unread</span></span
              >
            </a>
            <div class="reader-preferences">
              <ThemePicker compact />
              <ShortcutHelpControls show={() => shortcutHelp.show()} mobilePalette />
            </div>
            {#if data.selected &&
              !bookmark.trashed_at &&
              (article.has_reader || article.has_original)}
              <div class="reader-downloads">
                {#if article.has_reader}
                  <button
                    type="button"
                    class="button quiet"
                    disabled={savingOffline}
                    onclick={() => downloadOffline("reader")}>
                    <Icon name="download" size={16} /> Download Reader HTML
                  </button>
                {/if}
                {#if article.has_original}
                  <button
                    type="button"
                    class="button quiet"
                    disabled={savingOffline}
                    onclick={() => downloadOffline("original")}>
                    <Icon name="download" size={16} /> Download original layout
                  </button>
                {/if}
              </div>
              <p role="status" class={{ "visually-hidden": !offlineMessage }}>{offlineMessage}</p>
            {/if}
            <label class="auto-read-setting">
              <input
                type="checkbox"
                checked={showProgress}
                onchange={(event) => toggleReadingProgress(event.currentTarget.checked)}>
              <span>Show reading progress</span>
            </label>
            <label class="auto-read-setting">
              <input
                type="checkbox"
                checked={autoRead}
                onchange={(event) => toggleAutoRead(event.currentTarget.checked)}>
              <span>Mark read at the end <small>Reader view</small></span>
            </label>
            {#if !bookmark.trashed_at}
              {@render bookmarkDetails()}
            {/if}
            <details class="article-information">
              <summary>Article information</summary>
              {#if article.metadata?.description}
                <p>{article.metadata.description}</p>
              {/if}
              <dl>
                {#each articleFacts as [label, value] (label)}
                  {#if value}
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  {/if}
                {/each}
              </dl>
            </details>
            {@render history()}
          </div>
        </details>
      </div>
      {#if !bookmark.trashed_at ||
        data.previousArticle ||
        data.nextArticle ||
        (showProgress && progressVersion !== null)}
        <div class="article-reader-status">
          {#if !bookmark.trashed_at || data.previousArticle || data.nextArticle}
            <div class="reader-reading-actions">
              {#if !bookmark.trashed_at}
                <BookmarkStar
                  id={bookmark.id}
                  starred={bookmark.starred}
                  action={`?/star&${viewParams}`}
                  bind:button={starButton} />
                <form
                  class="reading-state"
                  method="POST"
                  action={`?/state&${viewParams}`}
                  {@attach enhance(() => {
                    changingState = true;
                    return async ({ update }) => {
                      try {
                        await update();
                      } finally {
                        changingState = false;
                      }
                    };
                  })}>
                  <button
                    type="submit"
                    name="state"
                    value={bookmark.read_at ? "unread" : "read"}
                    class="button primary"
                    bind:this={stateButton}
                    disabled={changingState}
                    aria-label={action}
                    title={action}
                    aria-keyshortcuts="M">
                    <Icon name={bookmark.read_at ? "unread" : "check"} size={16} /><span
                      >{action}</span
                    >
                  </button>
                  {#if fromQueue}
                    <button
                      type="submit"
                      name="state"
                      value="next"
                      class="button quiet"
                      disabled={changingState}
                      bind:this={nextReadButton}
                      aria-keyshortcuts="R"
                      aria-label="Mark read and open next"
                      title="Mark read and open next">
                      <span>Read &amp; next</span><Icon name="arrow-right" size={15} />
                    </button>
                  {/if}
                </form>
              {/if}
              <ReaderNeighbors previous={data.previousArticle} next={data.nextArticle} />
            </div>
          {/if}
          {#if showProgress && progressVersion !== null}
            <span
              class="reader-progress"
              role="progressbar"
              aria-valuenow={percentage}
              aria-label={`${percentage}% read${minutesLeft === null ? "" : `, approximately ${minutesLeft} minutes left`}`}>
              {#if minutesLeft !== null}
                <span>{minutesLeft} min left</span><span aria-hidden="true">·</span>
              {/if}
              <span>{percentage}%</span>
            </span>
          {/if}
        </div>
      {/if}
    </div>
    {#if originalView &&
      !data.liveOriginal &&
      data.assetMode === "proxied" &&
      (data.originalDirect || (frame && missingAssetsFrame === frame))}
      <div class="reader-asset-notice">
        <div class="reader-asset-message" role="status">
          <Icon name="info" size={18} />
          <div>
            {#if data.originalDirect}
              <strong>Publisher assets are loading directly</strong>
            {:else}
              <strong>Some publisher assets are missing</strong>
              <span>You can load them directly from the publisher for this view.</span>
            {/if}
          </div>
        </div>
        <form method="POST" action={`?/originalAssets&${viewParams}`}>
          <button
            type="submit"
            class="button quiet"
            name="mode"
            value={data.originalDirect ? "proxied" : "direct"}>
            {data.originalDirect ? "Use proxy" : "Allow for this view"}
          </button>
        </form>
      </div>
    {/if}
    {#if originalView && data.liveOriginal && frame && loadedFrame === frame && originalLiveNotice}
      <PublisherCaptureNotice notice={originalLiveNotice} originalUrl={bookmark.url} />
    {/if}
  </div>
  <ShortcutHelp
    actions={shortcuts}
    showControls={false}
    {frame}
    onSwipe={swipeArticle}
    bind:this={shortcutHelp} />
  {#if form && "copyError" in form}
    <p class="reader-notice failure" role="alert">{form.copyError}</p>
  {:else if data.copyFailure && !data.feedItem && !bookmark.trashed_at && !liveNotice}
    <p class="reader-notice failure" role="status">
      {bookmark.latest_version
        ? "The private copy couldn’t be refreshed."
        : "A private copy couldn’t be saved."}
      {data.copyFailure}
    </p>
  {/if}
  <p
    class={["reader-notice", { "visually-hidden": !notice, failure: notice?.error }]}
    role="status">
    {notice?.text ?? ""}
  </p>

  <div class="passage-feedback">
    <p role="status" class={{ "visually-hidden": !passageMessage }}>{passageMessage}</p>
  </div>

  {#if working}
    <span class="visually-hidden" role="status"
      >{bookmark.latest_version ? "Refreshing private copy…" : "Saving private copy…"}</span
    >
  {/if}

  {#if data.feedItem}
    {const item = $derived(data.feedItem)}
    <main class="reader" id="article" {@attach fromAction(readerSwipe, () => swipeArticle)}>
      <header class="reader-heading">
        <p class="bookmark-meta">
          <Icon name="rss" size={15} /> Saved feed item ·
          {bookmark.added_feed_title || bookmark.domain}
          {#if item.published_at}
            <FeedTimestamp value={item.published_at} published />
          {/if}
        </p>
        <h1>{item.title || displayTitle}</h1>
        {#if item.byline}
          <p class="feed-byline">{item.byline}</p>
        {/if}
        {#if item.topics.length}
          <p class="bookmark-meta">{item.topics.join(" · ")}</p>
        {/if}
      </header>
      <article class="article-body saved-feed-text">
        {#if item.text && item.summary && !item.text.replace(/\s+/g, " ").startsWith(item.summary)}
          <p><strong>{item.summary}</strong></p>
        {/if}
        <p>{item.text || item.summary}</p>
      </article>
      {#if feedRestriction}
        <p class="bookmark-meta">{feedRestriction.detail}</p>
      {/if}
      <div class="saved-feed-actions">
        {#if canLoadArticle}
          <a class="button primary" href={sourceUrl("article")}>
            {bookmark.latest_version ? "View saved article" : "Load full article"}
          </a>
        {/if}
        <a class="button quiet" href={bookmark.url} target="_blank" rel="noreferrer">
          Open original <Icon name="external" size={15} />
        </a>
        {#if item.discussion_url}
          <a class="button quiet" href={item.discussion_url} target="_blank" rel="noreferrer">
            Discussion{item.discussion_count === null ? "" : ` (${item.discussion_count})`}
          </a>
        {/if}
      </div>
    </main>
  {:else if data.comparison}
    <main class="reader" id="article">
      <header class="reader-heading">
        <h1>Version {data.comparison.previous} → {data.selected}</h1>
        <a class="button quiet" href={`?${readerParams({ compare: null })}`}>Back to article</a>
      </header>
      {#if data.comparison.matches}
        <p>The text matches. These versions differ in formatting or other markup.</p>
      {:else if data.comparison.changes}
        <p class="diff-key"><del>Removed</del> <ins>Added</ins></p>
        <p class="article-diff">
          {#each data.comparison.changes as change}
            {#if change.added}
              <ins>{change.value}</ins>
            {:else if change.removed}
              <del>{change.value}</del>
            {:else}
              {change.value}
            {/if}
          {/each}
        </p>
      {:else}
        <p>The changes are too extensive for an inline comparison.</p>
        <a href={`?${readerParams({ version: data.comparison.previous, compare: null })}`}
          >Open version {data.comparison.previous}</a
        >
      {/if}
    </main>
  {:else if originalView}
    <main class="original-page" id="article" {@attach fromAction(readerSwipe, () => swipeArticle)}>
      <h1 class="visually-hidden">{displayTitle}</h1>
      {#if !frame || loadedFrame !== frame}
        <div class="reader-asset-loading">
          {#if frame && slowFrame === frame}
            <span role="status">Original layout is taking longer than expected.</span>
          {:else}
            <span class="loading-spinner" aria-hidden="true"></span>
            <span role="status">Preparing original layout…</span>
          {/if}
          {#if article.has_reader || data.liveArticle}
            <a class="button quiet" href={`?${readerParams({ privateView: true })}`}
              >Read in Private</a
            >
          {/if}
        </div>
      {/if}
      {#key frameKey}
        <iframe
          bind:this={frame}
          onload={originalLoaded}
          title={`Original layout of ${displayTitle}`}
          src={originalSrc}
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
          referrerpolicy="no-referrer"></iframe>
      {/key}
    </main>
  {:else}
    <main class="reader" id="article" {@attach fromAction(readerSwipe, () => swipeArticle)}>
      <header class="reader-heading">
        <p class="bookmark-meta">
          <span>{data.youtubeVideo ? "YouTube" : bookmark.domain}</span>
          {#if displayByline}
            <span aria-hidden="true">·</span><span>{displayByline}</span>
          {/if}
        </p>
        <h1 lang={data.historical || !bookmark.title_override ? articleLanguage : undefined}>
          {displayTitle}
        </h1>
        <BookmarkLabels collection={currentCollection} tags={bookmark.tags} />
      </header>

      <ReaderAssetNotice blocked={liveArticle?.blocked ?? data.blockedAssets} />
      {#if liveArticle?.html && liveArchiveNotice}
        <PublisherCaptureNotice
          notice={liveArchiveNotice}
          hint="Highlights and passage notes are unavailable for this live article."
          originalUrl={bookmark.url} />
      {/if}
      {#if data.youtubeVideo}
        {#key bookmark.id}
          <YouTubeReader
            video={data.youtubeVideo}
            title={displayTitle}
            privateMode={data.privateReader}
            saved={Boolean(articleHtml)}
            importAction={bookmark.trashed_at || bookmark.copy_blocked || bookmark.latest_version
              ? null
              : `?/transcript&${viewParams}`} />
        {/key}
      {/if}
      {#if articleHtml}
        <article class="article-body" aria-label={displayTitle}>
          <!-- Article HTML is sanitized on the server. -->
          <div bind:this={passageRoot} tabindex="-1" lang={articleLanguage}>
            {@html articleHtml}
          </div>
          {#if selection &&
            selectionAnchor &&
            !selectingWithPointer &&
            selectionMatchesView(selection) &&
            !bookmark.trashed_at}
            <button
              type="button"
              class={["button primary passage-capture", { below: selectionAnchor.below }]}
              style:--selection-x={`${selectionAnchor.x}px`}
              style:top={`${selectionAnchor.y}px`}
              disabled={passageBusy}
              onmousedown={(event) => event.preventDefault()}
              onclick={() => updatePassage()}>
              Highlight selection
            </button>
          {/if}
          {#if passageAnchor && activePassage}
            <div
              class="passage-popover"
              role="dialog"
              aria-label="Highlighted text"
              tabindex="-1"
              bind:this={passagePopover}>
              {#if editingPassage === activePassage.id}
                {@render noteEditor(activePassage.id, "highlight-note", () =>
                  passagePopover?.focus(),
                )}
              {:else}
                {#if activePassage.note}
                  <p class="passage-note">{activePassage.note}</p>
                {/if}
                <div class="passage-actions">
                  {#if !bookmark.trashed_at}
                    <button
                      type="button"
                      class="button quiet"
                      disabled={passageBusy}
                      onclick={() =>
                        activePassage &&
                        editPassageNote(activePassage.id, activePassage.note, "highlight-note")}>
                      {activePassage.note ? "Edit note" : "Add note"}
                    </button>
                    <button
                      type="button"
                      class="button quiet"
                      disabled={passageBusy}
                      onclick={() => activePassage && updatePassage({ remove: activePassage.id })}>
                      Delete highlight
                    </button>
                  {/if}
                  {#if passageAnchor.link}
                    <a
                      class="button quiet"
                      href={passageAnchor.link}
                      target="_blank"
                      rel="noreferrer noopener">
                      Open link <Icon name="external" size={13} />
                    </a>
                  {/if}
                  <button
                    type="button"
                    class="button icon-only quiet"
                    aria-label="Close highlight actions"
                    onclick={() => closePassagePopover(true)}>
                    <Icon name="close" size={15} />
                  </button>
                </div>
              {/if}
            </div>
          {/if}
        </article>
      {:else if data.liveArticle}
        {#if liveArticle}
          <PublisherCaptureNotice
            notice={liveNotice ?? {
              title: "Live article unavailable",
              detail: liveArticle.error ?? liveFailure,
            }}
            originalUrl={bookmark.url} />
          <button class="button quiet" type="button" onclick={() => liveRetry++}>
            Retry live article
          </button>
        {:else}
          <p class="reader-status" role="status">Loading the live article…</p>
          <noscript
            ><p>
              <a href={bookmark.url} target="_blank" rel="noreferrer">Open the original</a> to read
              this article.
            </p></noscript
          >
        {/if}
      {:else if !data.youtubeVideo}
        <p class="reader-status">
          A readable copy is unavailable.
          <a href={bookmark.url} target="_blank" rel="noreferrer">Open the original</a>.
        </p>
      {/if}
    </main>
  {/if}
  <div class="article-reader-bottom">
    <ReaderNeighbors previous={data.previousArticle} next={data.nextArticle} mobile />
    {#if pastReaderStart && backLink}
      <ReaderTop back={backLink} frame={originalView ? frame : undefined} />
    {/if}
  </div>
</div>

{#snippet passages()}
  {#if (originalView || data.comparison) && article.has_reader && data.selected}
    <p class="passage-hint">
      <a href={highlightVersion(data.selected)}>Read in Private</a> to highlight text.
    </p>
  {:else if originalView && data.liveArticle && liveArticle?.revision}
    <p class="passage-hint">
      <a href={`?${readerParams({ privateView: true })}`}>Read in Private</a> to highlight text.
    </p>
  {:else if !bookmark.trashed_at &&
    (article.article_html || (data.privateReader && liveArticle?.revision))}
    <p class="passage-hint">Select article text to highlight a passage.</p>
  {/if}
  {#if data.highlights.length}
    <ul>
      {#each data.highlights as passage (passage.id)}
        <li>
          <blockquote>{passage.quote}</blockquote>
          {#if editingPassage === passage.id}
            {@render noteEditor(passage.id, `note-${passage.id}`)}
          {:else if passage.note}
            <p class="passage-note" id={`saved-note-${passage.id}`} tabindex="-1">{passage.note}</p>
          {/if}
          <div class="passage-actions">
            {#if passage.version}
              <a
                href={highlightVersion(passage.version, passage.id)}
                onclick={(event) => {
                  if (
                    passage.id === data.passageId &&
                    !originalView &&
                    !data.comparison &&
                    !event.metaKey &&
                    !event.ctrlKey &&
                    !event.shiftKey &&
                    !event.altKey &&
                    scrollToPassage(passage.id)
                  )
                    event.preventDefault();
                }}
                >Jump to passage</a
              >
            {:else if passage.live_revision && passageMatchesView(passage)}
              <button
                type="button"
                class="button quiet"
                onclick={() => scrollToPassage(passage.id)}>
                Jump to passage
              </button>
            {:else}
              <a href={originalPassageLink(passage.quote)} target="_blank" rel="noreferrer">
                Find on original <Icon name="external" size={13} />
              </a>
            {/if}
            {#if !bookmark.trashed_at && editingPassage !== passage.id}
              <button
                type="button"
                class="button quiet"
                disabled={passageBusy}
                onclick={() => editPassageNote(passage.id, passage.note, `note-${passage.id}`)}>
                {passage.note ? "Edit note" : "Add note"}
              </button>
              <button
                type="button"
                class="button quiet"
                disabled={passageBusy}
                onclick={() => updatePassage({ remove: passage.id })}>
                Remove
              </button>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="passage-hint">No passages saved yet.</p>
  {/if}
{/snippet}

<style>
@media (min-width: 350px) {
  .reader-tools-panel .compact-feed-switch {
    display: none;
  }
}
@media (max-width: 349px) {
  .reader-actions .feed-switch {
    display: none;
  }
}
@media (min-width: 350px) and (max-width: 374px) {
  .article-reader-bar:has(.feed-switch) {
    padding-inline: 8px;
  }
  .article-reader-bar .reader-actions:has(.feed-switch) {
    gap: 3px;
  }
}

.private-copy-panel p {
  margin: 0 0 0.65rem;
}
.private-copy-panel form + form {
  border-top: 1px solid var(--line);
  padding-top: 0.75rem;
}
@media (max-width: 700px) {
  .private-copy-label {
    display: none;
  }
}

.article-information {
  padding-block-end: 9px;
  border-block-end: 1px solid var(--line);
  font-size: 14px;
}
.article-information summary {
  cursor: pointer;
  font-weight: 650;
}
.article-information p {
  margin: 0.55rem 0;
}
.article-information dl {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 0.35rem 0.65rem;
  margin: 0.55rem 0 0;
  font-size: 13px;
}
.article-information dt {
  color: var(--muted);
}
.article-information dd {
  margin: 0;
  overflow-wrap: anywhere;
}
</style>

{#snippet noteEditor(id: string, inputId: string, onCancel?: () => void)}
  <form
    class="passage-note-form"
    onsubmit={(event) => {
      event.preventDefault();
      void updatePassage({ note: id });
    }}>
    <label for={inputId}>Passage note</label>
    <textarea id={inputId} maxlength="2000" rows="3" bind:value={passageNote}></textarea>
    <div class="passage-actions">
      <button type="submit" class="button primary" disabled={passageBusy}>Save note</button>
      <button
        type="button"
        class="button quiet"
        disabled={passageBusy}
        onclick={() => {
          editingPassage = null;
          onCancel?.();
        }}>
        Cancel
      </button>
    </div>
  </form>
{/snippet}

{#snippet bookmarkDetails()}
  <details class="bookmark-details" bind:open={detailsOpen}>
    <summary aria-keyshortcuts="T">Title, collection, tags and notes</summary>
    <form
      method="POST"
      action={`?/details&${viewParams}`}
      {@attach enhance(({ formData }) => {
        if (formData.get("collection") === (bookmark.collection_id ?? ""))
          formData.delete("collection");
        return async ({ result, update }) => {
          await update({ reset: false });
          if (result.type === "success") {
            tagOverride = undefined;
            toolsOpen = false;
            detailsOpen = false;
            toolsMenu.querySelector("summary")?.focus();
          }
        };
      })}>
      {#if form?.error}
        <p class="status failure" role="alert">{form.error}</p>
      {/if}
      <label for="bookmark-title">Title</label>
      <input
        id="bookmark-title"
        name="title"
        maxlength="500"
        placeholder={article.title === bookmark.url ? displayTitle : article.title}
        value={form && "title" in form ? form.title : (bookmark.title_override ?? "")}>
      <strong>Collection</strong>
      <ChoicePicker
        name="collection"
        label="Collection"
        options={destinations}
        bind:value={destination}
        searchPlaceholder={destinations.length > 8 ? "Find collection" : undefined}
        pageSize={30}
        inline />
      <label for="tags">Tags <span>Press Enter or type a comma to add a tag</span></label>
      <TagInput
        id="tags"
        tags={data.suggestedTags}
        value={tagDraft}
        inline
        onedit={(value) => (tagOverride = { id: bookmark.id, value })} />
      <label for="notes">Notes</label>
      <textarea
        id="notes"
        name="notes"
        rows="4"
        maxlength="8000"
        value={form && "notes" in form ? form.notes : bookmark.notes}></textarea>
      <button type="submit" class="button primary">Save details</button>
    </form>
  </details>
{/snippet}

{#snippet history()}
  <div class="reader-dates">
    {#if bookmark.trashed_at}
      <span>In Trash</span>
    {/if}
    {#if bookmark.imported_at}
      <span
        >Imported
        <time datetime={bookmark.imported_at.toISOString()}
          >{dateTime.format(bookmark.imported_at)} UTC</time
        ></span
      >
      {#if bookmark.saved_at.getTime() !== bookmark.imported_at.getTime()}
        <span
          >Originally saved
          <time datetime={bookmark.saved_at.toISOString()}
            >{dateTime.format(bookmark.saved_at)} UTC</time
          ></span
        >
      {/if}
    {:else}
      <span
        >Added
        <time datetime={bookmark.saved_at.toISOString()}
          >{dateTime.format(bookmark.saved_at)} UTC</time
        ></span
      >
      {#if bookmark.added_via === "feed"}
        <span>From feed · {bookmark.added_feed_title}</span>
      {:else if bookmark.added_via === "bookmarklet"}
        <span>Saved with the browser bookmarklet</span>
      {:else if bookmark.added_via === "iphone"}
        <span>Saved with the iPhone Share shortcut</span>
      {:else if bookmark.added_via === "link"}
        <span>Saved from a pasted link</span>
      {/if}
      {#if bookmark.added_device}
        <span>{bookmark.added_device === "mobile" ? "Mobile" : "Desktop"}</span>
      {/if}
    {/if}
    {#if bookmark.last_checked_at}
      <span title={bookmark.last_checked_at.toISOString()}>
        Checked
        <time datetime={bookmark.last_checked_at.toISOString()}
          >{dateTime.format(bookmark.last_checked_at)} UTC</time
        >
      </span>
    {/if}
    <span class="reader-feedback" role="status">
      {#if bookmark.capture_state === "pending" && bookmark.import_capture}
        Queued for capture
      {:else if working}
        {bookmark.latest_version ? "Refreshing…" : "Saving private copy…"}
      {:else if bookmark.capture_state === "unavailable" && data.versions.length}
        Refresh failed
      {:else if bookmark.last_check_changed === false}
        No changes
      {:else if bookmark.last_check_changed && (bookmark.latest_version ?? 0) > 1}
        Version {bookmark.latest_version} saved
      {/if}
    </span>
  </div>

  <div class="history-actions">
    <BookmarkActions
      inline
      id={bookmark.id}
      trashed={Boolean(bookmark.trashed_at)}
      action={`?/lifecycle&${viewParams}`}
      from={data.back} />
    {#if data.versions.length > 1}
      <form class="version-form" method="GET">
        <input type="hidden" name="from" value={data.back}>
        {#if data.privateView}
          <input type="hidden" name="assets" value="private">
        {/if}
        <span>Version</span>
        <ChoicePicker
          name="version"
          label="Article version"
          options={versionOptions}
          value={data.historical || data.comparison ? String(data.selected) : ""}
          inline />
        <button type="submit" class="button quiet">View</button>
      </form>

      {#if older && !data.comparison}
        <a
          class="button quiet"
          href={`?${readerParams({ version: data.selected, compare: older.version })}`}
          >Compare versions</a
        >
      {:else if data.comparison}
        <form class="version-form" method="GET">
          <input type="hidden" name="from" value={data.back}>
          <input type="hidden" name="version" value={data.selected}>
          {#if data.privateView}
            <input type="hidden" name="assets" value="private">
          {/if}
          <span>Compare with</span>
          <ChoicePicker
            name="compare"
            label="Compare with"
            options={comparisonOptions}
            value={String(data.comparison.previous)}
            inline />
          <button type="submit" class="button quiet">Compare</button>
        </form>
      {/if}
    {/if}
  </div>
  {#if data.historical && data.selected && !bookmark.trashed_at}
    <details>
      <summary>Delete version {data.selected}</summary>
      <p>
        This permanently removes this version and its Reader highlights, notes, and reading
        position. The bookmark and its other versions stay in your library.
      </p>
      <form method="POST" action={`?/deleteVersion&${viewParams}`} {@attach enhance()}>
        <input type="hidden" name="version" value={data.selected}>
        <ConfirmationActions label="Delete this version" name="confirm" value="yes" />
      </form>
    </details>
  {/if}
{/snippet}
