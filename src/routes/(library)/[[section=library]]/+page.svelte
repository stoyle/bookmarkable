<script lang="ts">
import ReorderDialog from "#lib/ReorderDialog.svelte";
import BookmarkLabels from "#lib/BookmarkLabels.svelte";
import BookmarkTile from "#lib/BookmarkTile.svelte";
import CollectionTools from "#lib/CollectionTools.svelte";
import { collectionChoices, hiddenCollectionCount } from "#lib/collections.ts";
import EmptyState from "#lib/EmptyState.svelte";
import InfiniteList from "#lib/InfiniteList.svelte";
import { listWindowUrl } from "#lib/list-window.ts";
import ConfirmationActions from "#lib/ConfirmationActions.svelte";
import { fromAction } from "svelte/attachments";
import { enhance } from "$app/forms";
import { afterNavigate, beforeNavigate, disableScrollHandling, goto } from "$app/navigation";
import { onDestroy, tick } from "svelte";
import { bookmarkTitle } from "#lib/bookmark-title.ts";
import { bookmarkTagsTextLimit } from "#lib/bookmark-input.ts";
import SaveLinkDialog from "#lib/SaveLinkDialog.svelte";
import BookmarkActions from "#lib/BookmarkActions.svelte";
import BookmarkStar from "#lib/BookmarkStar.svelte";
import ChoicePicker from "#lib/ChoicePicker.svelte";
import ReaderAssetsPicker from "#lib/ReaderAssetsPicker.svelte";
import TagInput from "#lib/TagInput.svelte";
import ShortcutHelp from "#lib/ShortcutHelp.svelte";
import { savedSearchPath } from "#lib/saved-search.ts";
import {
  adjacentIndex,
  bookmarkStarKey,
  bookmarkTrashKey,
  focusListItem,
  moveBookmarkToTrash,
} from "#lib/shortcuts.ts";
import {
  libraryReturnKey,
  type ListReturn,
  listRowTop,
  readListReturn,
  restoreListRow,
  returnBookmark,
  writeListReturn,
} from "#lib/library-return.ts";
import Icon from "#lib/Icon.svelte";
import ListThumbnail from "#lib/ListThumbnail.svelte";
import ActionFeedback from "#lib/ActionFeedback.svelte";
import { listSwipe } from "#lib/list-swipe.ts";
import { listAction } from "#lib/list-action.ts";
import { dismissibleDialog, dismissiblePopup } from "#lib/popup-dismissal.ts";
import {
  type LibraryFilters,
  libraryQuery,
  libraryUrl,
  readerUrl,
  snippetEnd,
  snippetStart,
} from "#lib/library-url.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let tools: CollectionTools;
let bulkCollection = $state("");
const destinations = $derived(collectionChoices(data.collections));
const currentCollection = $derived(data.collections.find((c) => c.id === data.filters.collection));
let saveDialog: SaveLinkDialog;
let searchInput: HTMLInputElement;
let libraryRoot: HTMLElement;
let keyboardInput = false;
let tagDialog: HTMLDialogElement;
let tagTarget = $state<{ id: string; label: string }>();
let tagDraft = $state("");
let tagError = $state("");
let savingTags = $state(false);
const readingAction = listAction("id");
let tagTrigger: HTMLElement | undefined;

function bookmarkLinks() {
  return Array.from(libraryRoot?.querySelectorAll<HTMLAnchorElement>(".bookmark-title") ?? []);
}

function bookmarkPosition(opened: string): ListReturn {
  const links = bookmarkLinks();
  const selected = links.find((link) => link.dataset.itemId === opened);
  return {
    path: activeUrl,
    opened,
    order: links.map((link) => link.dataset.itemId ?? ""),
    offset: window.scrollY,
    rowTop: listRowTop(selected),
    keyboard: Boolean(keyboardInput && document.activeElement?.closest(".bookmark-row")),
  };
}

function takeReadingReturn() {
  try {
    const saved = readListReturn(sessionStorage, activeUrl);
    if (saved) sessionStorage.removeItem(libraryReturnKey);
    return saved;
  } catch {
    return null;
  }
}

async function restoreReadingReturn(saved: ListReturn) {
  await tick();
  if (activeUrl !== saved.path) return;
  const link = restoreListRow(saved, bookmarkLinks());
  if (!saved.keyboard) return;
  (link ?? searchInput)?.focus({
    preventScroll: Boolean(link && saved.rowTop !== null),
  });
  keyboardInput = true;
}

function restoreAfterTrash(id: string) {
  const saved = bookmarkPosition(id);
  if (!saved.keyboard) return;
  const focused = document.activeElement;
  return () => {
    if (
      activeUrl !== saved.path ||
      (document.activeElement !== focused && document.activeElement !== document.body)
    )
      return;
    void restoreReadingReturn(saved);
  };
}

function moveBookmark(step: 1 | -1, arrow = false) {
  const links = bookmarkLinks();
  const active = document.activeElement;
  const current = active instanceof HTMLAnchorElement ? links.indexOf(active) : -1;
  if (arrow && current < 0 && active !== document.body) return false;
  const next = links[adjacentIndex(current, links.length, step)];
  if (!next) return false;
  keyboardInput = true;
  next.focus();
  return true;
}

async function editBookmarkTags(id: string, trigger: HTMLElement) {
  const bookmark = visibleBookmarks.find((item) => item.id === id);
  if (!bookmark || bookmark.trashed_at || tagTarget) return;
  tagTarget = { id, label: bookmarkTitle(bookmark.title, bookmark.url) };
  tagTrigger = trigger;
  tagDraft = bookmark.tags.join(", ");
  tagError = "";
  await tick();
  tagDialog.showModal();
  tagDialog.querySelector<HTMLInputElement>("#list-bookmark-tags")?.focus();
}

function editFocusedTags() {
  const link = bookmarkLinks().find((item) => item === document.activeElement);
  if (!link?.dataset.itemId || filters.view === "trash") return false;
  void editBookmarkTags(link.dataset.itemId, link);
  return true;
}

function starFocusedBookmark() {
  const button = document.activeElement
    ?.closest(".bookmark-row")
    ?.querySelector<HTMLButtonElement>("[data-bookmark-star]");
  if (!button || button.getAttribute("aria-disabled") === "true") return false;
  button.click();
  return true;
}

function restoreFocusAfterUnstar(id: string) {
  if (filters.view !== "starred") return;
  const links = bookmarkLinks();
  const opened = links.find((link) => link.dataset.itemId === id);
  if (!opened?.closest(".bookmark-row")?.contains(document.activeElement)) {
    return;
  }
  const order = links.map((link) => link.dataset.itemId ?? "");
  const path = activeUrl;
  return () => {
    if (activeUrl !== path || document.activeElement !== document.body) return;
    const remaining = bookmarkLinks();
    const target = returnBookmark(
      id,
      order,
      remaining.map((link) => link.dataset.itemId ?? ""),
    );
    (remaining.find((link) => link.dataset.itemId === target) ?? searchInput)?.focus({
      preventScroll: true,
    });
  };
}

function restoreTagFocus() {
  (tagTrigger?.isConnected ? tagTrigger : searchInput)?.focus({
    preventScroll: true,
  });
  tagTarget = undefined;
  tagTrigger = undefined;
}

const shortcuts = {
  "/": () => {
    searchInput.focus();
    searchInput.select();
  },
  n: () => saveDialog.open(),
  j: () => moveBookmark(1),
  k: () => moveBookmark(-1),
  t: editFocusedTags,
  [bookmarkStarKey]: starFocusedBookmark,
  [bookmarkTrashKey]: () => {
    keyboardInput = true;
    return moveBookmarkToTrash(document.activeElement?.closest(".bookmark-row"));
  },
  ArrowDown: () => moveBookmark(1, true),
  ArrowUp: () => moveBookmark(-1, true),
};

let filters = $derived(data.filters);
let title = $derived(
  {
    library: "Your library",
    queue: "Read later",
    starred: "Starred",
    trash: "Trash",
  }[filters.view],
);
let activeUrl = $derived(listWindowUrl(libraryUrl(filters), data.span));
let searchDraft = $state<string>();
type SearchOptions = Pick<LibraryFilters, "tags" | "host" | "status" | "sort">;
let filterDraft = $state<Partial<SearchOptions>>({});
let searchOptions = $derived({ ...filters, ...filterDraft });
let searchValue = $derived(searchDraft ?? filters.query);
const readingStatuses = [
  { value: "", label: "Any status" },
  { value: "unread", label: "Unread" },
  { value: "read", label: "Read" },
] as const;
let queueOrders = $derived([
  { value: "", label: filters.query ? "Best match" : "Newest first" },
  { value: "oldest", label: "Oldest first" },
] as const);
let websites = $derived([
  { value: "", label: "All websites" },
  ...[...new Set([searchOptions.host, ...data.hosts])]
    .filter(Boolean)
    .map((host) => ({ value: host, label: host })),
]);
let tagLookup = $state("");
let availableTags = $derived([...new Set([...searchOptions.tags, ...data.tags])]);
let matchingTags = $derived(
  availableTags.filter(
    (tag) => searchOptions.tags.includes(tag) || tag.includes(tagLookup.trim().toLowerCase()),
  ),
);
let activeSearch = $derived(
  savedSearchPath(libraryUrl({ ...searchOptions, query: searchValue, page: 1 })),
);
let saveSearchOpen = $state(false);
let saveSearchToggle = $state<HTMLElement>();
let searchTimer: ReturnType<typeof setTimeout> | undefined;
let searchNavigation: { href: string } | undefined;

function clearSearchTimer() {
  clearTimeout(searchTimer);
  searchTimer = undefined;
}

beforeNavigate(({ type, to }) => {
  if (to?.route.id === "/read/[id]" && to.params?.id) {
    writeListReturn(sessionStorage, bookmarkPosition(to.params.id));
  }
  if (type === "goto" && to && `${to.url.pathname}${to.url.search}` === searchNavigation?.href) {
    return;
  }
  searchNavigation = undefined;
  clearSearchTimer();
});

afterNavigate(({ from, type }) => {
  if (!searchNavigation) {
    searchDraft = undefined;
    filterDraft = {};
  }
  const fromArticle = from?.route.id === "/read/[id]";
  const browserBack =
    type === "enter" &&
    (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)
      ?.type === "back_forward";
  if (!fromArticle && !browserBack) return;
  const saved = takeReadingReturn();
  if (!saved) return;
  if (fromArticle) disableScrollHandling();
  void restoreReadingReturn(saved);
});

onDestroy(clearSearchTimer);

async function updateSearch(replace = true) {
  clearSearchTimer();
  const href = libraryUrl({
    ...searchOptions,
    query: libraryQuery(searchValue),
    page: 1,
  });
  if (href === activeUrl && !searchNavigation) return;
  const request = { href };
  searchNavigation = request;
  try {
    await goto(request.href, {
      replace,
      reset: false,
    });
  } finally {
    if (searchNavigation === request) searchNavigation = undefined;
  }
}

let filterPanel: HTMLDetailsElement;

function changeFilter(options: Partial<SearchOptions>) {
  filterDraft = { ...filterDraft, ...options };
  void updateSearch(false);
}

function typeSearch(value: string) {
  searchDraft = value;
  clearSearchTimer();
  searchTimer = setTimeout(() => void updateSearch(), 280);
}

let selecting = $state(false);
const board = $derived(filters.layout === "bookmarks");
let compactPins = $derived(data.compactPins);

function setCompactPins(compact: boolean) {
  compactPins = compact;
  try {
    // biome-ignore lint/suspicious/noDocumentCookie: Render the chosen layout on the first request.
    document.cookie = `pin-layout=${compact ? "compact" : "full"}; Path=/library; SameSite=Lax; Max-Age=31536000${location.protocol === "https:" ? "; Secure" : ""}`;
  } catch {
    // Switching layouts still works when browser storage is blocked.
  }
}

const byId = $derived(new Map(data.collections.map((c) => [c.id, c])));
let dragging = $state("");
let dropTarget = $state("");
let dropForm = $state<HTMLFormElement>();
let dropId = $state("");
let dropCollection = $state("");
let expandedParent = $state<string>();
const expanded = $derived(expandedParent === (currentCollection?.id ?? ""));
const children = $derived(
  data.collections.filter((c) => c.parent_id === (currentCollection?.id ?? null)),
);
const folders = $derived([
  ...(currentCollection
    ? [
        {
          id: currentCollection.parent_id ?? "",
          icon: "",
          name: byId.get(currentCollection.parent_id ?? "")?.name ?? "All collections",
          up: true,
        },
      ]
    : []),
  ...children.map((c) => ({ ...c, up: false })),
  { id: "unfiled", icon: "", name: "Unfiled", up: false },
]);
const hiddenFolders = $derived(hiddenCollectionCount(folders.length));
function dropZone(id: string) {
  return (element: HTMLElement) => {
    function over(event: DragEvent) {
      if (!dragging || !id) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      dropTarget = id;
    }
    function leave() {
      dropTarget = "";
    }
    async function drop(event: DragEvent) {
      if (!dragging || !id) return;
      event.preventDefault();
      dropId = dragging;
      dropCollection = id === "unfiled" ? "" : id;
      leave();
      dragging = "";
      await tick();
      dropForm?.requestSubmit();
    }
    element.addEventListener("dragover", over);
    element.addEventListener("dragleave", leave);
    element.addEventListener("drop", drop);
    return () => {
      element.removeEventListener("dragover", over);
      element.removeEventListener("dragleave", leave);
      element.removeEventListener("drop", drop);
    };
  };
}
let swipeEnabled = $derived(
  !board && !selecting && (filters.view === "queue" || filters.view === "library"),
);
let selection = $state<string[]>([]);
let selectionUrl = "";
const bulkActions = [
  { value: "read", label: "Mark read" },
  { value: "unread", label: "Mark unread" },
  { value: "move", label: "Move to collection" },
  { value: "add-tags", label: "Add tags" },
  { value: "remove-tags", label: "Remove tags" },
  { value: "trash", label: "Move to Trash" },
] as const;
let bulkCommand = $state<(typeof bulkActions)[number]["value"]>("read");
let bulkTags = $state("");
let applyingBulk = $state(false);
const visibleBookmarks = $derived(
  data.pins ? [...data.pins.items, ...data.recent, ...data.bookmarks] : data.bookmarks,
);
type TileBookmark = (typeof visibleBookmarks)[number];

function canSelect(bookmark: TileBookmark) {
  return (
    !filters.collection ||
    (bookmark.collection_id ?? "unfiled") === filters.collection ||
    Boolean(
      filters.tree &&
        bookmark.collection_id &&
        byId.get(bookmark.collection_id)?.ancestors.includes(filters.collection),
    )
  );
}

const selectableBookmarks = $derived(
  data.pins ? visibleBookmarks.filter(canSelect) : data.bookmarks,
);
let selectedIds = $derived(
  selectableBookmarks.filter((item) => selection.includes(item.id)).map(({ id }) => id),
);
let allSelected = $derived(
  selectableBookmarks.length > 0 && selectedIds.length === selectableBookmarks.length,
);
let editingTags = $derived(bulkCommand === "add-tags" || bulkCommand === "remove-tags");

$effect(() => {
  if (activeUrl !== selectionUrl) {
    selectionUrl = activeUrl;
    selection = [];
  }
});
const date = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const number = new Intl.NumberFormat("en");

function readUrl(id: string, passages = false) {
  const href = readerUrl(id, activeUrl);
  return passages ? `${href}${href.includes("?") ? "&" : "?"}passages=1` : href;
}

let hasFilters = $derived(
  Boolean(
    filters.collection || filters.query || filters.tags.length || filters.host || filters.status,
  ),
);
let filterLabel = $derived(
  [
    filters.query ? `“${filters.query}”` : "",
    filters.host,
    currentCollection?.name ?? (filters.collection === "unfiled" ? "Unfiled" : ""),
    ...filters.tags,
    filters.status === "unread" ? "Unread" : filters.status === "read" ? "Read" : "",
  ]
    .filter(Boolean)
    .join(" · "),
);

function actionUrl(name: string) {
  const query = activeUrl.split("?")[1];
  return `?/${name}${query ? `&${query}` : ""}`;
}
</script>

<svelte:document
  onpointerdown={() => {
    keyboardInput = false;
  }}
  onkeydown={() => {
    keyboardInput = true;
  }} />

<svelte:head>
  <title>{title} · Bookmarkable</title>
  <meta name="description" content="Your private library for bookmarks and saved articles.">
</svelte:head>

{#snippet tile(bookmark: TileBookmark, label: string, compact = false)}
  <li data-list-row class="bookmark-row tile-row">
    {#if selecting && canSelect(bookmark)}
      <input
        class="bookmark-selection"
        type="checkbox"
        form="bulk-bookmarks"
        name="ids"
        value={bookmark.id}
        checked={selection.includes(bookmark.id)}
        onchange={(event) =>
          (selection = event.currentTarget.checked
            ? [...selection, bookmark.id]
            : selection.filter((id) => id !== bookmark.id))}
        disabled={applyingBulk}
        aria-label={`Select: ${label}`}>
    {/if}
    <BookmarkTile
      {compact}
      {bookmark}
      {label}
      reader={readUrl(bookmark.id)}
      from={activeUrl}
      {actionUrl}
      folder={byId.get(bookmark.collection_id ?? "")?.name}
      icon={data.assetMode === "private" ? undefined : `/site-icon/${bookmark.id}`}
      drag={(id) => {
        dragging = id;
        dropTarget = "";
      }}
      move={() => tools.move(bookmark.id, bookmark.collection_id)}
      beforeChange={() => restoreAfterTrash(bookmark.id)}
      editTags={(trigger) => void editBookmarkTags(bookmark.id, trigger)} />
  </li>
{/snippet}

{#snippet recentBookmarks()}
  <div class="board-heading">
    <h2>Recently saved</h2>
    <span>{data.recent.length}</span>
  </div>
  {#if data.recent.length}
    <ul class="bookmark-list board" aria-label="Recently saved" {@attach fromAction(focusListItem)}>
      {#each data.recent as bookmark (bookmark.id)}
        {@render tile(bookmark, bookmarkTitle(bookmark.title, bookmark.url))}
      {/each}
    </ul>
  {:else}
    <p class="board-hint">
      {data.pins?.items.length ? "All your bookmarks are pinned." : "Save a link to get started."}
    </p>
  {/if}
{/snippet}

<main class="library" bind:this={libraryRoot}>
  <header class="library-heading">
    <div class="library-title">
      <h1>{title}</h1>
      <div class="library-tools">
        <ReaderAssetsPicker
          action={actionUrl("readerAssets")}
          mode={data.assetMode}
          filtering={data.trackerFiltering} />
        {#if data.captureQueued}
          <a class="button quiet" href="/capture/queue"
            ><Icon name="clock" size={16} /> Capture queue</a
          >
        {/if}
        <ShortcutHelp actions={shortcuts} />
        <button type="button" class="button primary save-trigger" onclick={() => saveDialog.open()}>
          <Icon name="plus" size={17} /> Save link
        </button>
      </div>
    </div>
    {#if filters.view === "trash"}
      <p>Items are permanently deleted 24 hours after they’re moved to Trash.</p>
      <details {@attach fromAction(dismissiblePopup)}>
        <summary class="button quiet"><Icon name="trash" size={16} /> Empty trash</summary>
        <form method="POST" action="?/emptyTrash" {@attach enhance()}>
          <p>
            Permanently delete everything in Trash, including items outside the current filters?
            This cannot be undone.
          </p>
          <ConfirmationActions label="Empty trash" name="confirm" value="yes" />
        </form>
      </details>
    {/if}
  </header>

  <div class="library-options">
    <CollectionTools
      bind:this={tools}
      items={data.collections}
      counts={data.collectionCounts}
      nested={data.nested}
      {filters}
      {actionUrl} />
    {#if filters.view === "library"}
      <form
        class="layout"
        method="POST"
        action={actionUrl("layout")}
        aria-label="Library view"
        {@attach enhance()}>
        <button
          type="submit"
          name="layout"
          value="list"
          aria-label="List"
          aria-pressed={!board}
          title="List">
          <Icon name="list" size={16} /><span>List</span>
        </button>
        <button
          type="submit"
          name="layout"
          value="bookmarks"
          aria-label="Bookmarks"
          aria-pressed={board}
          title="Bookmarks">
          <Icon name="grid" size={16} /><span>Bookmarks</span>
        </button>
      </form>
    {/if}
  </div>
  {#if currentCollection && children.length}
    {const nested = $derived(data.nested[currentCollection.id] ?? 0)}
    <label class="include-children">
      <input
        type="checkbox"
        checked={filters.tree ?? false}
        onchange={(event) =>
          void goto(libraryUrl({ ...filters, tree: event.currentTarget.checked, page: 1 }), {
            reset: false,
          })}>
      Include subcollections
      <span>{number.format(nested)} {nested === 1 ? "bookmark" : "bookmarks"}</span>
    </label>
  {/if}
  <SaveLinkDialog
    choices={destinations}
    initialCollection={currentCollection?.id ?? ""}
    bind:this={saveDialog}
    action={actionUrl("save")}
    existingTags={data.tags} />
  <dialog
    class="app-dialog"
    bind:this={tagDialog}
    aria-labelledby="list-tags-heading"
    {@attach fromAction(dismissibleDialog, () => () => !savingTags)}
    onclose={restoreTagFocus}>
    <header class="dialog-heading">
      <h2 id="list-tags-heading">Edit tags</h2>
      <button
        type="button"
        class="button icon-only"
        aria-label="Close"
        disabled={savingTags}
        onclick={() => tagDialog.close()}>
        <Icon name="close" size={17} />
      </button>
    </header>
    {#if tagTarget}
      <p>{tagTarget.label}</p>
      <form
        method="POST"
        action={actionUrl("tags")}
        class="save-form"
        {@attach enhance(({ cancel }) => {
          if (savingTags) return cancel();
          savingTags = true;
          tagError = "";
          return async ({ result, update }) => {
            try {
              if (result.type === "failure") {
                tagError =
                  typeof result.data?.error === "string"
                    ? result.data.error
                    : "Could not update tags.";
              } else {
                await update({ reset: false });
                if (result.type === "success") tagDialog.close();
              }
            } finally {
              savingTags = false;
            }
          };
        })}>
        <input type="hidden" name="id" value={tagTarget.id}>
        <label for="list-bookmark-tags">Tags</label>
        <TagInput
          id="list-bookmark-tags"
          tags={data.tags}
          bind:value={tagDraft}
          placeholder="Tags, separated by commas"
          readonly={savingTags}
          inline />
        {#if tagError}
          <p class="status failure" role="alert">{tagError}</p>
        {/if}
        <button type="submit" class="button primary" disabled={savingTags}>
          {savingTags ? "Saving…" : "Save tags"}
        </button>
      </form>
    {/if}
  </dialog>
  <noscript>
    <form method="POST" action={actionUrl("save")} class="save-fallback">
      <label for="save-fallback-url">Article URL</label>
      <input
        id="save-fallback-url"
        name="url"
        type="url"
        maxlength="4096"
        required
        value={form && "input" in form ? form.input : ""}>
      <label for="save-fallback-tags">Tags (optional)</label>
      <input
        id="save-fallback-tags"
        name="tags"
        type="text"
        maxlength={bookmarkTagsTextLimit}
        value={form && "tags" in form ? form.tags : ""}>
      <label class="read-later-option">
        <input
          type="checkbox"
          name="readLater"
          value="yes"
          checked={form && "readLater" in form ? form.readLater !== false : true}>
        Add to Read later
      </label>
      <input type="hidden" name="readLater" value="no">
      <button type="submit" class="button primary">Save link</button>
    </form>
  </noscript>
  <ActionFeedback toast result={form} href={form?.savedId ? readUrl(form.savedId) : undefined} />

  <form
    method="GET"
    action={libraryUrl({ view: filters.view })}
    class={["search-form", { "library-search": filters.view === "library" }]}
    role="search"
    onsubmit={(event) => {
      event.preventDefault();
      void updateSearch();
    }}>
    {#if filters.collection}
      <input type="hidden" name="collection" value={filters.collection}>
      {#if filters.tree !== undefined}
        <input type="hidden" name="tree" value={filters.tree ? "1" : "0"}>
      {/if}
    {/if}
    <label class="visually-hidden" for="search">Search bookmarks</label>
    <div class="input-group">
      <Icon name="search" size={18} />
      <input
        id="search"
        bind:this={searchInput}
        name="q"
        type="search"
        enterkeyhint="search"
        maxlength="300"
        value={searchValue}
        oninput={(event) => {
          if (!(event instanceof InputEvent && event.isComposing)) {
            typeSearch(event.currentTarget.value);
          }
        }}
        oncompositionstart={clearSearchTimer}
        oncompositionend={(event) => typeSearch(event.currentTarget.value)}
        placeholder="Search bookmarks">
    </div>
    <button type="submit" class="button quiet search-submit">Search</button>
    {#if activeSearch}
      <details
        class="save-search"
        bind:open={saveSearchOpen}
        {@attach fromAction(dismissiblePopup)}>
        <summary
          class="button icon-only"
          aria-label="Save search"
          title="Save search"
          bind:this={saveSearchToggle}>
          <Icon name="saved-search" size={18} />
        </summary>
        <div class="save-search-options">
          <input type="hidden" form="save-library-search" name="path" value={activeSearch}>
          <input
            form="save-library-search"
            name="name"
            aria-label="Search name"
            placeholder="Search name"
            maxlength="80"
            required>
          <button type="submit" form="save-library-search" class="button primary">Save</button>
        </div>
      </details>
    {/if}
    {#if filters.view === "queue"}
      <div class="queue-sort">
        <ChoicePicker
          name="sort"
          label="Queue order"
          options={queueOrders}
          value={searchOptions.sort}
          onchange={(sort) => changeFilter({ sort })} />
      </div>
    {/if}
    <details
      class="search-filters"
      bind:this={filterPanel}
      {@attach fromAction(dismissiblePopup)}
      ontoggle={() => {
        if (!filterPanel.open) tagLookup = "";
      }}>
      <summary class="button quiet">
        Filters{filters.host || filters.tags.length || filters.status ? " •" : ""}
      </summary>
      <div class="search-filter-options">
        <div class="filter-choice">
          <span>Website</span>
          <ChoicePicker
            name="host"
            label="Website"
            options={websites}
            value={searchOptions.host}
            onchange={(host) => changeFilter({ host })}
            searchPlaceholder="Find a website"
            pageSize={40}
            inline />
        </div>
        {#if filters.view !== "trash"}
          <fieldset class="tag-filter">
            <legend>Tags</legend>
            {#if availableTags.length > 8}
              <input
                class="tag-lookup"
                type="search"
                bind:value={tagLookup}
                aria-label="Find a tag"
                placeholder="Find a tag"
                onkeydown={(event) => {
                  if (event.key === "Enter") event.preventDefault();
                }}>
            {/if}
            <div class="tag-filter-options">
              {#each matchingTags as tag (tag)}
                <label>
                  <input
                    type="checkbox"
                    name="tag"
                    value={tag}
                    checked={searchOptions.tags.includes(tag)}
                    disabled={searchOptions.tags.length >= 20 && !searchOptions.tags.includes(tag)}
                    onchange={(event) =>
                      changeFilter({
                        tags: event.currentTarget.checked
                          ? [...searchOptions.tags, tag]
                          : searchOptions.tags.filter((value) => value !== tag),
                      })}>
                  <span>{tag}</span>
                </label>
              {:else}
                <span role="status"
                  >{availableTags.length ? "No matching tags" : "No tags yet"}</span
                >
              {/each}
            </div>
          </fieldset>
        {/if}
        {#if filters.view !== "queue"}
          <div class="filter-choice">
            <span>Reading status</span>
            <ChoicePicker
              name="status"
              label="Reading status"
              options={readingStatuses}
              value={searchOptions.status}
              onchange={(status) => changeFilter({ status })}
              inline />
          </div>
        {/if}
      </div>
    </details>
    {#if (selecting || selectableBookmarks.length) && filters.view !== "trash"}
      <button
        type="button"
        class="button icon-only select-bookmarks"
        aria-label="Select bookmarks"
        aria-pressed={selecting}
        title={selecting ? "Done selecting" : "Select bookmarks"}
        onclick={() => {
          selecting = !selecting;
          selection = [];
        }}>
        <Icon name="select" size={18} />
      </button>
    {/if}
  </form>

  {#if activeSearch}
    <form
      id="save-library-search"
      action={actionUrl("saveSearch")}
      method="POST"
      {@attach enhance(() => async ({ result, update }) => {
        await update();
        if (result.type === "success") {
          saveSearchOpen = false;
          saveSearchToggle?.focus();
        }
      })}></form>
  {/if}
  {#if data.savedSearches.length}
    <div class="saved-search-bar">
      <nav class="utility-nav" aria-label="Saved searches">
        {#each data.savedSearches as search (search.id)}
          <a
            class="button quiet saved-search-link"
            href={search.path}
            aria-current={search.path === libraryUrl({ ...filters, page: 1 }) ? "page" : undefined}
            >{search.name}</a
          >
        {/each}
      </nav>
    </div>
  {/if}

  {#if data.resume && filters.view === "queue" && !hasFilters}
    <a class="continue-reading" href={readerUrl(data.resume.id, activeUrl, data.resume.layout)}>
      <span>Continue reading</span>
      <strong>{bookmarkTitle(data.resume.title, data.resume.url)}</strong>
      <Icon name="arrow-right" size={16} />
    </a>
  {/if}

  {#if selecting && selectableBookmarks.length && filters.view !== "trash"}
    <form
      id="bulk-bookmarks"
      class="bulk-form"
      method="POST"
      action={actionUrl(bulkCommand === "move" ? "move" : "bulk")}
      {@attach enhance(() => {
        applyingBulk = true;
        return async ({ result, update }) => {
          try {
            await update({ reset: false });
            if (result.type === "success") {
              selection = [];
              bulkTags = "";
            }
          } finally {
            applyingBulk = false;
          }
        };
      })}>
      <label class="select-all">
        <input
          type="checkbox"
          checked={allSelected}
          disabled={applyingBulk}
          onchange={(event) =>
            (selection = event.currentTarget.checked
              ? selectableBookmarks.map(({ id }) => id)
              : [])}>
        <span>Select loaded bookmarks</span>
      </label>
      <span role="status">{selectedIds.length} selected</span>
      <ChoicePicker
        name="action"
        label="Bulk action"
        options={bulkActions}
        bind:value={bulkCommand}
        disabled={applyingBulk} />
      {#if bulkCommand === "move"}
        <ChoicePicker
          name="collection"
          label="Destination"
          options={destinations}
          bind:value={bulkCollection}
          disabled={applyingBulk}
          searchPlaceholder={destinations.length > 8 ? "Find collection" : undefined}
          pageSize={30} />
      {:else if editingTags}
        <label class="visually-hidden" for="bulk-tags">Tags</label>
        <div class="bulk-tags-field">
          <TagInput
            id="bulk-tags"
            tags={data.tags}
            placeholder="Tags, separated by commas"
            bind:value={bulkTags}
            readonly={applyingBulk}
            required />
        </div>
      {/if}
      <button type="submit" class="button primary" disabled={!selectedIds.length || applyingBulk}>
        {applyingBulk ? "Applying…" : bulkCommand === "trash" ? "Move to Trash" : "Apply"}
      </button>
    </form>
  {/if}

  {#if board}
    <form method="POST" hidden action={actionUrl("move")} bind:this={dropForm} {@attach enhance()}>
      <input type="hidden" name="ids" value={dropId}>
      <input type="hidden" name="collection" value={dropCollection}>
    </form>
  {/if}
  {#if data.pins}
    <div class="board-heading">
      <h2>Pinned</h2>
      {#if filters.collection}
        <span class="pin-scope">All collections</span>
      {/if}
      {#if data.pins.items.length}
        <div class="layout pin-layout" role="group" aria-label="Pinned card layout">
          <button type="button" aria-pressed={compactPins} onclick={() => setCompactPins(true)}>
            Compact
          </button>
          <button type="button" aria-pressed={!compactPins} onclick={() => setCompactPins(false)}>
            Full
          </button>
        </div>
      {/if}
      {#if data.pins.items.length > 1 || data.pins.page > 1}
        <ReorderDialog {actionUrl} kind="pins" />
      {/if}
      {#if data.pins.page > 1 || data.pins.hasNext}
        <nav aria-label="Pinned pages">
          {#if data.pins.page > 1}
            <a
              class="button icon-only"
              aria-label="Previous pinned bookmarks"
              data-sveltekit-reset="false"
              href={listWindowUrl(
                libraryUrl({ ...filters, pinPage: data.pins.page - 1 }),
                data.span,
              )}>
              <Icon name="arrow-left" size={16} />
            </a>
          {/if}
          {#if data.pins.hasNext}
            <a
              class="button icon-only"
              aria-label="Next pinned bookmarks"
              data-sveltekit-reset="false"
              href={listWindowUrl(
                libraryUrl({ ...filters, pinPage: data.pins.page + 1 }),
                data.span,
              )}>
              <Icon name="arrow-right" size={16} />
            </a>
          {/if}
        </nav>
      {/if}
    </div>
    {#if data.pins.items.length}
      {#key data.pins.page}
        <ul
          class={["bookmark-list board pins", { compact: compactPins }]}
          aria-label="Pinned bookmarks"
          {@attach fromAction(focusListItem)}>
          {#each data.pins.items as bookmark (bookmark.id)}
            {@render tile(bookmark, bookmarkTitle(bookmark.title, bookmark.url), compactPins)}
          {/each}
        </ul>
      {/key}
    {:else}
      <p class="board-hint">Use the pin on a bookmark to keep it here across collections.</p>
    {/if}

    <div class="board-heading collections-heading">
      <h2>Collections</h2>
      {#if children.length > 1}
        <ReorderDialog {actionUrl} kind="collections" parent={currentCollection?.id ?? ""} />
      {/if}
    </div>
    {#key currentCollection?.id}
      <nav class="folders" aria-label="Browse collections">
        {#each folders.slice(
          0,
          expanded ? folders.length : folders.length - hiddenFolders,
        ) as folder (folder.id)}
          <div
            class={[
              "folder",
              { over: dropTarget === folder.id && Boolean(dragging) && Boolean(folder.id) },
            ]}
            {@attach dropZone(folder.id)}>
            <a
              href={libraryUrl({ ...filters, collection: folder.id, tree: undefined, page: 1 })}
              aria-current={folder.id === filters.collection ? "page" : undefined}
              title={folder.name}>
              {#if folder.icon}
                <span aria-hidden="true">{folder.icon}</span>
              {:else}
                <Icon name={folder.up ? "arrow-up" : "folder"} size={17} />
              {/if}
              <span class="folder-name">{folder.name}</span>
              <small
                >{number.format(
                  (data.collectionCounts[folder.id] ?? 0) + (data.nested[folder.id] ?? 0),
                )}</small
              >
            </a>
            {#if !folder.up && folder.id !== "unfiled"}
              <button
                type="button"
                title="Edit collection"
                aria-label={`Edit collection: ${folder.name}`}
                onclick={() => tools.edit(folder.id)}>
                <Icon name="edit" size={15} />
              </button>
            {/if}
          </div>
        {/each}
        {#if hiddenFolders}
          <button
            class="button quiet"
            type="button"
            aria-expanded={expanded}
            onclick={() => (expandedParent = expanded ? undefined : (currentCollection?.id ?? ""))}>
            {expanded ? "Show fewer" : `+ ${hiddenFolders} more`}
          </button>
        {/if}
      </nav>
    {/key}
    {#if filters.collection}
      <div class="board-heading">
        <h2>{filterLabel}</h2>
        <span role="status"
          >{number.format(
            (data.collectionCounts[filters.collection] ?? 0) +
              (filters.tree ? (data.nested[filters.collection] ?? 0) : 0),
          )}</span
        >
        <a
          href={libraryUrl({ view: filters.view, layout: filters.layout })}
          aria-label="Reset library filters"
          >Reset</a
        >
      </div>
      {#if !data.matchingCount && !data.recent.length}
        <p class="board-hint">No unpinned bookmarks in this collection.</p>
      {/if}
    {:else}
      {@render recentBookmarks()}
      {#if data.matchingCount}
        {#if filters.older !== false || filters.page > 1}
          <div class="board-heading">
            <h2>Older bookmarks</h2>
            <span>{number.format(data.matchingCount)}</span>
            <a href={libraryUrl({ ...filters, older: false, page: 1 })} data-sveltekit-reset="false"
              >Hide</a
            >
          </div>
        {:else}
          <a
            class="button quiet older-link"
            data-sveltekit-reset="false"
            href={libraryUrl({ ...filters, older: true })}>
            Show older bookmarks ({number.format(data.matchingCount)})
            <Icon name="chevron-down" size={16} />
          </a>
        {/if}
      {/if}
    {/if}
  {:else}
    <div class="filter-summary">
      <span role="status">
        {number.format(data.matchingCount)}
        {data.matchingCount === 1 ? "bookmark" : "bookmarks"}{hasFilters ? ` · ${filterLabel}` : ""}
      </span>
      {#if hasFilters}
        <a
          href={libraryUrl({ view: filters.view, sort: filters.sort, layout: filters.layout })}
          aria-label="Reset library filters"
          >Reset</a
        >
      {/if}
    </div>
  {/if}

  <InfiniteList
    automatic={!filters.collection || !data.recent.length}
    page={filters.page}
    span={data.span}
    hasNext={data.hasNext}
    hrefFor={(page) => libraryUrl({ ...filters, page })}
    paused={selecting ||
      libraryQuery(searchValue) !== filters.query ||
      Boolean(tagTarget) ||
      readingAction.pending.size > 0}>
    {#if data.bookmarks.length}
      <ul
        class={["bookmark-list", { board }]}
        aria-label={data.pins ? "Older bookmarks" : "Bookmarks"}
        {@attach fromAction(focusListItem)}
        {@attach fromAction(listSwipe, () => swipeEnabled)}>
        {#each data.bookmarks as bookmark (bookmark.id)}
          {const label = $derived(bookmarkTitle(bookmark.title, bookmark.url))}
          {#if board}
            {@render tile(bookmark, label)}
          {:else}
            <li data-list-row class={{ "swipe-item": swipeEnabled }}>
              {#if swipeEnabled}
                {#if filters.view === "queue" || bookmark.read_at}
                  <button
                    type="button"
                    class="swipe-action"
                    data-swipe-action="state"
                    disabled={readingAction.pending.has(bookmark.id)}>
                    {#if bookmark.read_at}
                      <Icon name="clock" size={23} />Read later
                    {:else}
                      <Icon name="check" size={23} />Mark read
                    {/if}
                  </button>
                {/if}
                <button type="button" class="swipe-action" data-swipe-action="trash">
                  <Icon name="trash" size={22} />Trash
                </button>
              {/if}
              <div class="bookmark-row">
                <div class="bookmark-leading">
                  {#if selecting && filters.view !== "trash"}
                    <input
                      class="bookmark-selection"
                      type="checkbox"
                      form="bulk-bookmarks"
                      name="ids"
                      value={bookmark.id}
                      bind:group={selection}
                      disabled={applyingBulk}
                      aria-label={`Select: ${label}`}>
                  {/if}
                  <div class="bookmark-preview">
                    <ListThumbnail
                      fallback={bookmark.has_reader ? "book" : "link"}
                      src={bookmark.thumbnail_key && data.assetMode !== "private"
                        ? `/thumbnail/${bookmark.id}?v=${bookmark.thumbnail_key}`
                        : undefined} />
                    {#if bookmark.has_reader}
                      <span
                        class="local-copy"
                        role="img"
                        aria-label="Private copy saved in Bookmarkable"
                        title="Private copy saved in Bookmarkable">
                        <Icon name="bookmark" size={14} />
                      </span>
                    {/if}
                  </div>
                </div>
                <div class="bookmark-content">
                  <div class="bookmark-meta">
                    {#if !bookmark.read_at && !bookmark.trashed_at && filters.view !== "queue"}
                      <span class="unread-indicator">Unread</span>
                    {/if}
                    <span title={bookmark.domain}>{bookmark.publisher || bookmark.domain}</span>
                    <span aria-hidden="true">·</span>
                    <time datetime={bookmark.saved_at.toISOString()}
                      >Added {date.format(bookmark.saved_at)}</time
                    >
                    {#if bookmark.reading_minutes}
                      <span aria-hidden="true">·</span
                      ><span>{bookmark.reading_minutes} min read</span>
                    {/if}
                    {#if bookmark.passage_count}
                      <span aria-hidden="true">·</span>
                      <a class="bookmark-passages" href={readUrl(bookmark.id, true)}>
                        {bookmark.passage_count}
                        {bookmark.passage_count === 1 ? "passage" : "passages"}
                      </a>
                    {/if}
                    {#if bookmark.trashed_at}
                      <span aria-hidden="true">·</span>
                      <time datetime={bookmark.trashed_at.toISOString()}
                        >Trashed {date.format(bookmark.trashed_at)}</time
                      >
                    {/if}
                    {#if !bookmark.trashed_at &&
                      (bookmark.capture_state === "pending" ||
                        bookmark.capture_state === "fetching")}
                      <span aria-hidden="true">·</span
                      ><span
                        >{bookmark.capture_state === "pending" && bookmark.import_capture
                          ? "Reader queued"
                          : "Preparing reader…"}</span
                      >
                    {:else if bookmark.capture_state === "unavailable" && !bookmark.has_reader}
                      <span aria-hidden="true">·</span><span>Link only</span>
                    {/if}
                  </div>
                  <h2>
                    <a
                      class="bookmark-title"
                      data-item-id={bookmark.id}
                      href={readUrl(bookmark.id)}
                      title={label}
                      >{label}</a
                    >
                  </h2>
                  {#if bookmark.snippet}
                    <p class="excerpt search-match">
                      {#each bookmark.snippet.split(
                        new RegExp(`(${snippetStart}[^${snippetEnd}]*${snippetEnd})`, "g"),
                      ) as part}
                        {#if part.startsWith(snippetStart) && part.endsWith(snippetEnd)}
                          <mark>{part.slice(1, -1)}</mark>
                        {:else}
                          {part}
                        {/if}
                      {/each}
                    </p>
                  {:else if bookmark.excerpt}
                    <p class="excerpt">{bookmark.excerpt}</p>
                  {/if}
                  <BookmarkLabels
                    collection={byId.get(bookmark.collection_id ?? "")}
                    tags={bookmark.tags}
                    {filters} />
                </div>
                <div class="row-action">
                  <a
                    class="button icon-only"
                    href={bookmark.url}
                    target="_blank"
                    rel="noreferrer"
                    title="Open original"
                    aria-label={`Open original: ${label}`}>
                    <Icon name="external" size={16} />
                  </a>
                  {#if !bookmark.trashed_at}
                    <BookmarkStar
                      id={bookmark.id}
                      {label}
                      starred={bookmark.starred}
                      action={actionUrl("star")}
                      beforeSave={() => restoreFocusAfterUnstar(bookmark.id)} />
                  {/if}
                  <BookmarkActions
                    id={bookmark.id}
                    {label}
                    trashed={Boolean(bookmark.trashed_at)}
                    action={actionUrl("lifecycle")}
                    from={activeUrl}
                    beforeChange={() => restoreAfterTrash(bookmark.id)}
                    move={() => tools.move(bookmark.id, bookmark.collection_id)}
                    editTags={(trigger) => void editBookmarkTags(bookmark.id, trigger)} />
                  {#if !bookmark.trashed_at}
                    <form
                      method="POST"
                      action={actionUrl("state")}
                      aria-busy={readingAction.pending.has(bookmark.id)}
                      {@attach enhance(readingAction.submit)}>
                      <input type="hidden" name="id" value={bookmark.id}>
                      <input
                        type="hidden"
                        name="state"
                        value={bookmark.read_at ? "unread" : "read"}>
                      <input type="hidden" name="from" value={activeUrl}>
                      <button
                        type="submit"
                        class="button icon-only"
                        data-swipe-state
                        disabled={readingAction.pending.has(bookmark.id)}
                        title={bookmark.read_at ? "Mark unread" : "Mark read"}
                        aria-label={`${bookmark.read_at ? "Mark unread" : "Mark read"}: ${label}`}>
                        <Icon name={bookmark.read_at ? "unread" : "check"} size={18} />
                      </button>
                    </form>
                  {/if}
                </div>
              </div>
            </li>
          {/if}
        {/each}
      </ul>
    {:else if !data.pins || (data.matchingCount && filters.page > 1)}
      <EmptyState
        icon={hasFilters
          ? "search"
          : filters.view === "queue"
            ? "clock"
            : filters.view === "starred"
              ? "star"
              : filters.view === "trash"
                ? "trash"
                : "bookmark"}
        title={data.matchingCount
          ? "No bookmarks on this page"
          : hasFilters
            ? "No matching bookmarks"
            : filters.view === "queue"
              ? "You’re all caught up"
              : filters.view === "trash"
                ? "Trash is empty"
                : filters.view === "starred"
                  ? "No starred bookmarks yet"
                  : "No bookmarks yet"}>
        {#if data.matchingCount}
          <a href={libraryUrl({ ...filters, page: 1 })}
            >Back to the first page <Icon name="arrow-right" size={15} /></a
          >
        {:else if hasFilters}
          <p>Try a different search or reset your filters.</p>
        {:else if filters.view === "queue"}
          <a href="/library">Browse the library <Icon name="arrow-right" size={15} /></a>
        {:else if filters.view === "library"}
          <p>Save a link to add your first article.</p>
        {:else if filters.view === "starred"}
          <a href="/library">Browse the library <Icon name="arrow-right" size={15} /></a>
        {/if}
      </EmptyState>
    {/if}
  </InfiniteList>
  {#if data.pins && filters.collection && data.recent.length}
    {@render recentBookmarks()}
  {/if}
</main>

<style>
.include-children {
  display: flex;
  width: fit-content;
  align-items: center;
  gap: 7px;
  margin: 0 0 12px;
  font-size: 14px;
  cursor: pointer;
}
.include-children input {
  margin: 0;
  width: 17px;
  height: 17px;
}
.include-children span {
  font-size: 13px;
  color: var(--muted);
}
.library-options:has(.layout) {
  display: flex;
  align-items: center;
  gap: 8px;
  justify-content: space-between;
  margin: 8px 0 12px;
}
.layout {
  display: flex;
  border: 1px solid var(--line);
  border-radius: 9px;
  padding: 2px;
  gap: 2px;
  background: var(--surface);
}
.layout button {
  display: flex;
  align-items: center;
  gap: 6px;
  justify-content: center;
  min-height: 30px;
  padding: 4px 10px;
  color: var(--muted);
  background: none;
  border: 0;
  border-radius: 6px;
  font-weight: 600;
  font-size: 14px;
}
.layout button[aria-pressed="true"] {
  background: var(--nav-active);
  color: var(--green);
}
.board-heading {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  align-items: center;
  margin: 22px 0 8px;
  color: var(--muted);
  font-size: 13px;
  overflow-wrap: anywhere;
}
.collections-heading {
  justify-content: space-between;
}
.board-heading h2 {
  margin: 0;
  font: 400 28px / 1.1 var(--serif);
  color: var(--ink);
}
.pin-layout {
  margin-left: auto;
}
.pin-layout button {
  font-size: 13px;
}
.board-heading nav {
  display: flex;
}
.older-link {
  margin-top: 16px;
}
.board-hint {
  color: var(--muted);
  font-size: 14px;
  margin: 8px 0;
}
.folders {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 170px), 1fr));
  gap: 7px;
  margin: 10px 0;
}
.folder {
  display: flex;
  min-width: 0;
  background: var(--accent);
  border-radius: 9px;
}
.folder button {
  background: transparent;
  color: var(--muted);
  border: none;
  border-radius: 9px;
  display: grid;
  place-items: center;
  width: 36px;
  flex: none;
}
.folder button:hover,
.folder button:focus-visible {
  background: var(--nav-active);
  color: var(--green);
}
.folder a {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  color: var(--green);
  padding: 10px;
  border-radius: 9px;
  text-decoration: none;
  font-size: 14px;
  font-weight: 600;
}
.folders a :global(svg) {
  flex: none;
}
.folders a small {
  flex: none;
  margin-left: auto;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
  font-weight: 500;
}
.folders a .folder-name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.folder:is(.over, :has(a:hover), :has(a[aria-current])) {
  background: var(--nav-active);
  outline: 1px solid var(--green);
}
.board {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 248px), 1fr));
  gap: 12px;
  margin-top: 12px;
}
.pins.compact {
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 185px), 1fr));
  gap: 8px;
}
.board .tile-row {
  display: flex;
  align-items: stretch;
  padding: 0;
  border: 0;
  min-width: 0;
}
.tile-row input {
  align-self: center;
}
@media (max-width: 700px) {
  .layout button {
    padding: 4px 8px;
    min-height: 36px;
  }
  .layout button span {
    display: none;
  }
  .folders {
    display: flex;
    overflow-x: auto;
    padding: 2px;
    margin: 9px -2px;
    scrollbar-width: thin;
    scroll-snap-type: x proximity;
  }
  .folder button {
    width: 40px;
    min-height: 42px;
  }
  .folder {
    flex: none;
    max-width: 75%;
    scroll-snap-align: start;
  }
  .pins.compact {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .pins:not(.compact):has(li + li) {
    display: flex;
    overflow-x: auto;
    scroll-snap-type: x proximity;
    scrollbar-width: thin;
    padding: 3px;
    margin-inline: -3px;
  }
  .pins:not(.compact) .tile-row {
    flex: 0 0 min(88%, 310px);
    scroll-snap-align: start;
  }
  .board {
    gap: 8px;
  }
}
@media (max-width: 470px) {
  .board-heading:has(.pin-layout) {
    column-gap: 6px;
  }
  .board-heading:has(.pin-layout) .pin-scope {
    display: none;
  }
  .pin-layout button {
    padding-inline: 6px;
  }
}
@media (max-width: 360px) {
  .board-heading:has(.pin-layout) {
    column-gap: 3px;
  }
  .pin-layout button {
    padding-inline: 4px;
  }
}
@media (max-width: 550px), (min-width: 701px) and (max-width: 900px) {
  .search-form.library-search {
    display: flex;
    flex-wrap: nowrap;
  }
  .library-search .input-group {
    flex: 1;
    min-width: 0;
    padding-left: 8px;
    gap: 5px;
  }
  .library-search .search-filters summary {
    padding-inline: 7px;
  }
}
</style>
