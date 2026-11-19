<script lang="ts">
import { enhance } from "$app/forms";
import { afterNavigate, beforeNavigate, goto } from "$app/navigation";
import { onDestroy, onMount } from "svelte";
import { bookmarkTitle } from "#lib/bookmark-title.ts";
import SaveLinkDialog from "#lib/SaveLinkDialog.svelte";
import BookmarkActions from "#lib/BookmarkActions.svelte";
import ThemePicker from "#lib/ThemePicker.svelte";
import ShortcutHelp from "#lib/ShortcutHelp.svelte";
import { savedSearchPath } from "#lib/saved-search.ts";
import { adjacentIndex } from "#lib/shortcuts.ts";
import Icon from "#lib/Icon.svelte";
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
let saveDialog: SaveLinkDialog;
let searchInput: HTMLInputElement;
let bookmarkList = $state<HTMLUListElement>();
let sidebarCollapsed = $state(false);
let mobileMenuOpen = $state(false);
let mobileMenu: HTMLDivElement;
let mobileMenuToggle: HTMLButtonElement;

onMount(() => {
  try {
    sidebarCollapsed =
      localStorage.getItem("bookmarkable-sidebar") === "collapsed";
  } catch {
    // The sidebar can still be toggled when storage is unavailable.
  }
});

function toggleSidebar() {
  sidebarCollapsed = !sidebarCollapsed;
  try {
    localStorage.setItem(
      "bookmarkable-sidebar",
      sidebarCollapsed ? "collapsed" : "expanded",
    );
  } catch {
    // The chosen state still applies to the current page.
  }
}

function moveBookmark(step: 1 | -1, arrow = false) {
  const links = Array.from(
    bookmarkList?.querySelectorAll<HTMLAnchorElement>(".bookmark-title") ?? [],
  );
  const active = document.activeElement;
  const current = links.findIndex((link) => link === active);
  if (arrow && current < 0 && active !== document.body) return false;
  const next = links[adjacentIndex(current, links.length, step)];
  if (!next) return false;
  next.focus();
  return true;
}

const shortcuts = {
  "/": () => {
    searchInput.focus();
    searchInput.select();
  },
  n: () => saveDialog.open(),
  j: () => moveBookmark(1),
  k: () => moveBookmark(-1),
  ArrowDown: () => moveBookmark(1, true),
  ArrowUp: () => moveBookmark(-1, true),
};

const navigation = [
  { view: "library", label: "Library", icon: "book" },
  { view: "queue", label: "Read later", icon: "clock" },
  { view: "archive", label: "Archived", icon: "archive" },
  { view: "trash", label: "Trash", icon: "trash" },
] as const;
const sidebarGroups = [
  {
    label: "Library tools",
    items: [
      { href: "/saved-searches", label: "Saved searches", icon: "search" },
      { href: "/tags", label: "Tags", icon: "tag" },
      { href: "/health", label: "Library health", icon: "health" },
      { href: "/import", label: "Import bookmarks", icon: "upload" },
      {
        href: "/export",
        label: "Export library",
        icon: "download",
        download: true,
      },
      { href: "/capture/iphone", label: "Save from iPhone", icon: "phone" },
    ],
  },
  {
    label: "About Bookmarkable",
    items: [
      { href: "/about/how-it-works", label: "How this works", icon: "info" },
      {
        href: "/about/comparison",
        label: "How this compares",
        icon: "compare",
      },
    ],
  },
] as const;

let filters = $derived(data.filters);
let title = $derived(
  {
    library: "Your library",
    queue: "Read later",
    archive: "Archived",
    trash: "Trash",
  }[filters.view],
);
let activeUrl = $derived(libraryUrl(filters));
let searchDraft = $state<string>();
type SearchOptions = Pick<LibraryFilters, "tags" | "host" | "status" | "sort">;
let filterDraft = $state<Partial<SearchOptions>>({});
let searchOptions = $derived({ ...filters, ...filterDraft });
let searchValue = $derived(searchDraft ?? filters.query);
let activeSearch = $derived(
  savedSearchPath(
    libraryUrl({ ...searchOptions, query: searchValue, page: 1 }),
  ),
);
let saveSearchOpen = $state(false);
let searchTimer: ReturnType<typeof setTimeout> | undefined;
let searchNavigation: { href: string } | undefined;

function clearSearchTimer() {
  clearTimeout(searchTimer);
  searchTimer = undefined;
}

beforeNavigate(({ type, to }) => {
  if (
    type === "goto" && to &&
    `${to.url.pathname}${to.url.search}` === searchNavigation?.href
  ) {
    return;
  }
  searchNavigation = undefined;
  clearSearchTimer();
});

afterNavigate(() => {
  mobileMenuOpen = false;
  if (!searchNavigation) {
    searchDraft = undefined;
    filterDraft = {};
  }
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
  const request = searchNavigation = { href };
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
let filterToggle: HTMLElement;

function closePopoversOnOutsideClick(event: PointerEvent) {
  const path = event.composedPath();
  if (
    mobileMenuOpen && !path.includes(mobileMenu) &&
    !path.includes(mobileMenuToggle)
  ) {
    mobileMenuOpen = false;
  }
  if (filterPanel?.open && !path.includes(filterPanel)) {
    filterPanel.open = false;
  }
}

function closePopoversOnEscape(event: KeyboardEvent) {
  if (
    event.key !== "Escape" || event.defaultPrevented ||
    document.querySelector("dialog[open]")
  ) return;
  if (filterPanel?.open) {
    event.preventDefault();
    filterPanel.open = false;
    filterToggle.focus();
  } else if (mobileMenuOpen) {
    event.preventDefault();
    mobileMenuOpen = false;
    mobileMenuToggle.focus();
  }
}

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
let selection = $state<string[]>([]);
let selectionUrl = "";
let bulkCommand = $state("archive");
let bulkTags = $state("");
let applyingBulk = $state(false);
let selectedIds = $derived(
  data.bookmarks.filter((item) => selection.includes(item.id)).map(({ id }) =>
    id
  ),
);
let allSelected = $derived(
  data.bookmarks.length > 0 && selectedIds.length === data.bookmarks.length,
);
let editingTags = $derived(
  bulkCommand === "add-tags" || bulkCommand === "remove-tags",
);

$effect(() => {
  if (activeUrl !== selectionUrl) {
    selectionUrl = activeUrl;
    selection = [];
  }
});
let bookmarklet = $derived(
  `javascript:(()=>{const p=new URLSearchParams({url:location.href,title:document.title.slice(0,500)});const q=String(window.getSelection()||"").trim().slice(0,2000);if(q)p.set("quote",q);window.open(${
    JSON.stringify(data.origin + "/capture#")
  }+p,"bookmarkable-capture","popup,noopener,noreferrer,width=460,height=260")})()`,
);

const date = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function readUrl(id: string, passages = false) {
  const href = readerUrl(id, activeUrl);
  return passages ? `${href}${href.includes("?") ? "&" : "?"}passages=1` : href;
}

let hasFilters = $derived(
  Boolean(
    filters.query || filters.tags.length || filters.host || filters.status,
  ),
);
let filterLabel = $derived(
  [
    filters.query ? `“${filters.query}”` : "",
    filters.host,
    ...filters.tags,
    filters.status === "unread"
      ? "Unread"
      : filters.status === "read"
      ? "Read"
      : "",
  ].filter(Boolean).join(" · "),
);

function actionUrl(name: string) {
  return `?/${name}${
    activeUrl.startsWith("/?") ? `&${activeUrl.slice(2)}` : ""
  }`;
}
</script>

<svelte:document onpointerdown={closePopoversOnOutsideClick}
  onkeydown={closePopoversOnEscape} />

<svelte:head>
  <title>{title} · Bookmarkable</title>
  <meta name="description"
    content="Your private library for bookmarks and saved articles.">
</svelte:head>

<a class="skip-link" href="#library">Skip to content</a>
<div class="app-shell" class:sidebar-collapsed={sidebarCollapsed}>
  <aside class="sidebar">
    <div class="sidebar-heading">
      <a class="brand" href="/" title="Bookmarkable">
        <span class="brand-icon"><Icon name="bookmark" size={18} /></span>
        <span class="brand-name"
          class:desktop-sidebar-label-hidden={sidebarCollapsed}>Bookmarkable</span>
      </a>
      <button type="button" class="button icon-only sidebar-toggle"
        aria-expanded={!sidebarCollapsed} aria-controls="library-navigation"
        aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        onclick={toggleSidebar}><Icon name="sidebar" size={17} /></button>
      <button type="button" class="button quiet mobile-menu-toggle"
        bind:this={mobileMenuToggle}
        aria-expanded={mobileMenuOpen} aria-controls="sidebar-secondary"
        onclick={() => mobileMenuOpen = !mobileMenuOpen}>
        <Icon name={mobileMenuOpen ? "close" : "menu"} size={18} /> Menu
      </button>
    </div>

    <nav id="library-navigation" aria-label="Library" class="nav">
      {#each navigation as item (item.view)}
        <a class:active={filters.view === item.view}
          aria-current={filters.view === item.view ? "page" : undefined}
          title={sidebarCollapsed ? item.label : undefined}
          href={libraryUrl(item.view === "library" || item.view === "queue"
            ? { ...filters, view: item.view, page: 1 }
            : { view: item.view })}>
          <Icon name={item.icon} size={17} />
          <span class:desktop-sidebar-label-hidden={sidebarCollapsed}>{item.label}</span>
          {#if item.view === "queue"}
            <span class="unread-badge">{data.unread}<span class="visually-hidden"> unread</span></span>
          {/if}
        </a>
      {/each}
    </nav>

    <div id="sidebar-secondary" class="sidebar-secondary"
      class:mobile-open={mobileMenuOpen} bind:this={mobileMenu}>
    {#each sidebarGroups as group (group.label)}
      <nav class="nav sidebar-group" aria-label={group.label}>
        {#each group.items as item (item.href)}
          <a href={item.href} title={sidebarCollapsed ? item.label : undefined}
            download={"download" in item ? "" : undefined}>
            <Icon name={item.icon} size={17} />
            <span class:desktop-sidebar-label-hidden={sidebarCollapsed}>{item.label}</span>
          </a>
        {/each}
      </nav>
    {/each}

    <div class="sidebar-group sidebar-actions">
      <details class="bookmarklet">
        <summary><Icon name="link" size={17} /> Browser bookmarklet</summary>
        <p>Drag this link to your bookmarks bar. Click it on a page to save it. Select text first to save a passage, too.</p>
        <a class="button quiet" href={bookmarklet}
          onclick={(event) => event.preventDefault()}>
          <Icon name="bookmark" size={15} /> Save to Bookmarkable
        </a>
      </details>
    </div>
    <div class="sidebar-appearance">
      <nav class="nav" aria-label="Account">
        <a href="/account" title={sidebarCollapsed ? "Account" : undefined}>
          <Icon name="account" size={17} />
          <span class:desktop-sidebar-label-hidden={sidebarCollapsed}>Account</span>
        </a>
        {#if data.isAdmin}
          <a href="/admin" title={sidebarCollapsed ? "Invitations" : undefined}>
            <Icon name="invite" size={17} />
            <span class:desktop-sidebar-label-hidden={sidebarCollapsed}>Invitations</span>
          </a>
        {/if}
      </nav>
      <ThemePicker compact={sidebarCollapsed} />
    </div>
    </div>
  </aside>

  <main class="library" id="library">
    <header class="library-heading">
      <div class="library-title">
        <h1>{title}</h1>
        <div class="library-tools">
          <form method="POST" action={actionUrl("privateReader")} use:enhance>
            <button class="button quiet private-reader-switch" name="enabled"
              value={data.privateReader ? "off" : "on"} role="switch"
              aria-checked={data.privateReader}
              title="Read without loading publisher assets or preview images">
              <span class="switch-track" aria-hidden="true"></span> Private Reader
            </button>
          </form>
          {#if data.captureQueued}
            <a class="button quiet" href="/capture/queue"><Icon name="clock" size={16} /> Capture queue</a>
          {/if}
          <ShortcutHelp actions={shortcuts} />
          <button type="button" class="button primary save-trigger" onclick={() => saveDialog.open()}>
            <Icon name="plus" size={17} /> Save link
          </button>
        </div>
      </div>
      {#if filters.view === "trash"}
        <p>Items are permanently deleted 24 hours after they’re moved to Trash.</p>
        <form method="POST" action="?/emptyTrash" use:enhance>
          <button class="button quiet">Empty trash</button>
        </form>
      {/if}
    </header>

    <SaveLinkDialog bind:this={saveDialog} action={actionUrl("save")} />
    <noscript>
      <form method="POST" action={actionUrl("save")} class="save-fallback">
        <label for="save-fallback-url">Article URL</label>
        <input id="save-fallback-url" name="url" type="url" maxlength="4096" required
          value={form && "input" in form ? form.input : ""}>
        <label for="save-fallback-tags">Tags (optional)</label>
        <input id="save-fallback-tags" name="tags" type="text" maxlength="800"
          value={form && "tags" in form ? form.tags : ""}>
        <button class="button primary">Save link</button>
      </form>
    </noscript>
    {#if form?.error}
      <p class="status failure" role="alert">{form.error}</p>
    {:else if form?.message}
      <p class="status" role="status">
        {form.message}
        {#if form.savedId}<a href={readUrl(form.savedId)}>View bookmark</a>{/if}
      </p>
    {/if}

    <form method="GET" action="/" class="search-form" role="search"
      onsubmit={(event) => {
        event.preventDefault();
        void updateSearch();
      }}
    >
      {#if filters.view !== "library"}<input type="hidden" name="view" value={filters.view}>{/if}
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
          placeholder="Search bookmarks"
        >
      </div>
      <button class="button quiet search-submit">Search</button>
      {#if filters.view === "queue"}
        <label class="visually-hidden" for="sort">Queue order</label>
        <select id="sort" name="sort" value={searchOptions.sort}
          onchange={(event) => changeFilter({sort: event.currentTarget.value === "oldest" ? "oldest" : ""})}>
          <option value="">{filters.query ? "Best match" : "Newest first"}</option>
          <option value="oldest">Oldest first</option>
        </select>
      {/if}
      <details class="search-filters" bind:this={filterPanel}>
        <summary class="button quiet" bind:this={filterToggle}>Filters{filters.host || filters.tags.length || filters.status ? " •" : ""}</summary>
        <div class="search-filter-options">
          <label for="host">Website</label>
          <select id="host" name="host" value={searchOptions.host}
            onchange={(event) => changeFilter({ host: event.currentTarget.value })}>
            <option value="">All websites</option>
            {#if filters.host && !data.hosts.includes(filters.host)}<option value={filters.host}>{filters.host}</option>{/if}
            {#each data.hosts as host (host)}<option value={host}>{host}</option>{/each}
          </select>
          {#if filters.view !== "trash"}
            <fieldset class="tag-filter">
              <legend>Tags</legend>
              {#each [...new Set([...searchOptions.tags, ...data.tags])] as tag (tag)}
                <label>
                  <input type="checkbox" name="tag" value={tag}
                    checked={searchOptions.tags.includes(tag)}
                    disabled={searchOptions.tags.length >= 20 && !searchOptions.tags.includes(tag)}
                    onchange={(event) => changeFilter({ tags: event.currentTarget.checked
                      ? [...searchOptions.tags, tag]
                      : searchOptions.tags.filter((value) => value !== tag) })}>
                  <span>{tag}</span>
                </label>
              {:else}
                <span>No tags yet</span>
              {/each}
            </fieldset>
          {/if}
          {#if filters.view !== "queue"}
            <label for="status">Reading status</label>
            <select id="status" name="status" value={searchOptions.status}
              onchange={(event) => {
                const value = event.currentTarget.value;
                changeFilter({ status: value === "read" || value === "unread" ? value : "" });
              }}>
              <option value="">Any status</option>
              <option value="unread">Unread</option>
              <option value="read">Read</option>
            </select>
          {/if}
        </div>
      </details>
    </form>

    {#if activeSearch || data.savedSearches.length}
      <div class="saved-search-bar">
        {#if activeSearch}
          <details bind:open={saveSearchOpen}>
            <summary class="button quiet">Save search</summary>
            <form action={actionUrl("saveSearch")} method="POST" class="utility-nav"
              use:enhance={() => async ({ result, update }) => {
                await update();
                if (result.type === "success") saveSearchOpen = false;
              }}>
              <input type="hidden" name="path" value={activeSearch}>
              <label>
                <span class="visually-hidden">Search name</span>
                <input name="name" placeholder="Search name" maxlength="80" required>
              </label>
              <button class="button primary">Save</button>
            </form>
          </details>
        {/if}
        {#if data.savedSearches.length}
          <nav class="utility-nav" aria-label="Saved searches">
            {#each data.savedSearches as search (search.id)}
              <a class="button quiet saved-search-link" href={search.path}
                aria-current={search.path === libraryUrl({ ...filters, page: 1 }) ? "page" : undefined}>{search.name}</a>
            {/each}
          </nav>
        {/if}
      </div>
    {/if}

    {#if data.resume && (filters.view === "queue" || filters.view === "library") && !hasFilters}
      <a class="continue-reading" href={readerUrl(data.resume.id, activeUrl, data.resume.layout)}>
        <span>Continue reading</span>
        <strong>{bookmarkTitle(data.resume.title, data.resume.url)}</strong>
        <Icon name="arrow-right" size={16} />
      </a>
    {/if}

    <p class="visually-hidden" role="status">
      {#if hasFilters}
        {data.bookmarks.length
          ? `Showing ${data.bookmarks.length} ${data.bookmarks.length === 1 ? "bookmark" : "bookmarks"}`
          : "No matching bookmarks"}
        for {filterLabel}.
      {/if}
    </p>
    {#if hasFilters}
      <div class="filter-summary">
        <span>Results for {filterLabel}</span>
        <a href={libraryUrl({ view: filters.view, sort: filters.sort })}>Clear filters</a>
      </div>
    {/if}

    {#if data.bookmarks.length}
      {#if filters.view !== "trash"}
        <div class="selection-toolbar">
          <button type="button" class="button quiet" aria-pressed={selecting}
            onclick={() => { selecting = !selecting; selection = []; }}>
            {selecting ? "Done selecting" : "Select bookmarks"}
          </button>
          {#if selecting}
            <form id="bulk-bookmarks" class="bulk-form" method="POST" action={actionUrl("bulk")}
              use:enhance={() => {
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
              }}>
              <label class="select-all">
                <input type="checkbox" checked={allSelected} disabled={applyingBulk}
                  onchange={(event) => selection = event.currentTarget.checked
                    ? data.bookmarks.map(({ id }) => id)
                    : []}>
                <span>Select this page</span>
              </label>
              <span role="status">{selectedIds.length} selected</span>
              <label class="visually-hidden" for="bulk-action">Bulk action</label>
              <select id="bulk-action" name="action" bind:value={bulkCommand} disabled={applyingBulk}>
                <option value="archive">Archive</option>
                <option value="read">Mark read</option>
                <option value="unread">Mark unread</option>
                <option value="add-tags">Add tags</option>
                <option value="remove-tags">Remove tags</option>
              </select>
              {#if editingTags}
                <label class="visually-hidden" for="bulk-tags">Tags</label>
                <input id="bulk-tags" name="tags" maxlength="800" placeholder="Tags, separated by commas"
                  bind:value={bulkTags} readonly={applyingBulk} required>
              {/if}
              <button class="button primary" disabled={!selectedIds.length || applyingBulk}>
                {applyingBulk ? "Applying…" : "Apply"}
              </button>
            </form>
          {/if}
        </div>
      {/if}
      <ul class="bookmark-list" aria-label="Bookmarks" bind:this={bookmarkList}>
        {#each data.bookmarks as bookmark (bookmark.id)}
          {@const label = bookmarkTitle(bookmark.title, bookmark.url)}
          <li class="bookmark-row">
            <div class="bookmark-leading">
              {#if selecting && filters.view !== "trash"}
                <input class="bookmark-selection" type="checkbox" form="bulk-bookmarks"
                  name="ids" value={bookmark.id} bind:group={selection} disabled={applyingBulk}
                  aria-label={`Select: ${label}`}>
              {/if}
            <div class="thumbnail-slot" aria-hidden="true">
              <Icon name={bookmark.has_reader ? "book" : "link"} size={18} />
              {#if bookmark.thumbnail_key && !data.privateReader}
                {#key bookmark.thumbnail_key}
                <img class="bookmark-thumbnail" src={`/thumbnail/${bookmark.id}?v=${bookmark.thumbnail_key}`} alt="" width="64" height="48"
                  loading="lazy" decoding="async" referrerpolicy="no-referrer"
                  onerror={(event) => event.currentTarget.setAttribute("hidden", "")}>
                {/key}
              {/if}
            </div>
            </div>
            <div class="bookmark-content">
              <div class="bookmark-meta">
                {#if !bookmark.read_at && !bookmark.trashed_at && filters.view !== "queue"}
                  <span class="unread-indicator">Unread</span>
                {/if}
                <span>{bookmark.domain}</span>
                <span aria-hidden="true">·</span>
                <time datetime={bookmark.saved_at.toISOString()}>Added {date.format(bookmark.saved_at)}</time>
                {#if filters.view === "queue" && bookmark.reading_minutes}
                  <span aria-hidden="true">·</span><span>{bookmark.reading_minutes} min read</span>
                {/if}
                {#if bookmark.passage_count}
                  <span aria-hidden="true">·</span>
                  <a class="bookmark-passages" href={readUrl(bookmark.id, true)}>
                    {bookmark.passage_count} {bookmark.passage_count === 1 ? "passage" : "passages"}
                  </a>
                {/if}
                {#if bookmark.trashed_at}
                  <span aria-hidden="true">·</span>
                  <time datetime={bookmark.trashed_at.toISOString()}>Trashed {date.format(bookmark.trashed_at)}</time>
                {:else if bookmark.archived_at}
                  <span aria-hidden="true">·</span><span class="bookmark-archived">Archived</span>
                {/if}
                {#if !bookmark.trashed_at && (bookmark.capture_state === "pending" || bookmark.capture_state === "fetching")}
                  <span aria-hidden="true">·</span><span>{bookmark.capture_state === "pending" && bookmark.import_capture ? "Reader queued" : "Preparing reader…"}</span>
                {:else if bookmark.capture_state === "unavailable" && !bookmark.has_reader}
                  <span aria-hidden="true">·</span><span>Link only</span>
                {/if}
              </div>
              <h2><a class="bookmark-title" href={readUrl(bookmark.id)} title={label}>{label}</a></h2>
              {#if bookmark.snippet}
                <p class="excerpt search-match">
                  {#each bookmark.snippet.split(new RegExp(`(${snippetStart}[^${snippetEnd}]*${snippetEnd})`, "g")) as part}
                    {#if part.startsWith(snippetStart) && part.endsWith(snippetEnd)}
                      <mark>{part.slice(1, -1)}</mark>
                    {:else}{part}{/if}
                  {/each}
                </p>
              {:else if bookmark.excerpt}
                <p class="excerpt">{bookmark.excerpt}</p>
              {/if}
              {#if bookmark.tags.length}
                <ul class="tags" aria-label="Tags">
                  {#each bookmark.tags as tag (tag)}
                    <li><a href={libraryUrl({ ...filters, tags: [tag], page: 1 })}>{tag}</a></li>
                  {/each}
                </ul>
              {/if}
            </div>
            <div class="row-action">
            <a class="button icon-only" href={bookmark.url} target="_blank" rel="noreferrer"
              title="Open original" aria-label={`Open original: ${label}`}>
              <Icon name="external" size={16} />
            </a>
            {#if !bookmark.trashed_at}
            <form method="POST" action={actionUrl("state")} use:enhance>
              <input type="hidden" name="id" value={bookmark.id}>
              <input type="hidden" name="state" value={bookmark.read_at ? "unread" : "read"}>
              <input type="hidden" name="from" value={activeUrl}>
              <button
                class="button icon-only"
                title={bookmark.read_at ? "Mark unread" : "Mark read"}
                aria-label={`${bookmark.read_at ? "Mark unread" : "Mark read"}: ${label}`}
              ><Icon name={bookmark.read_at ? "clock" : "check"} size={18} /></button>
            </form>
            {/if}
            <BookmarkActions id={bookmark.id} {label} archived={Boolean(bookmark.archived_at)}
              trashed={Boolean(bookmark.trashed_at)} action={actionUrl("lifecycle")} from={activeUrl} />
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <section class="empty" aria-label="Library status">
        <span class="empty-icon">
          <Icon name={hasFilters ? "search" : filters.view === "queue" ? "clock" : "bookmark"} size={24} />
        </span>
        <h2>
          {hasFilters
            ? "No matching bookmarks"
            : filters.view === "queue"
            ? "You’re all caught up"
            : filters.view === "archive"
            ? "No archived bookmarks"
            : filters.view === "trash"
            ? "Trash is empty"
            : "No bookmarks yet"}
        </h2>
        {#if hasFilters}
          <p>Try a different search or clear your filters.</p>
        {:else if filters.view === "queue"}
          <a href="/">Browse the library <Icon name="arrow-right" size={15} /></a>
        {:else if filters.view === "library"}
          <p>Save a link to add your first article.</p>
        {/if}
      </section>
    {/if}

    {#if filters.page > 1 || data.hasNext}
      <nav class="pagination" aria-label="Pagination">
        {#if filters.page > 1}
          <a class="button quiet" href={libraryUrl({ ...filters, page: filters.page - 1 })}>
            <Icon name="arrow-left" size={16} /> Previous
          </a>
        {/if}
        {#if data.hasNext}
          <a class="button quiet" href={libraryUrl({ ...filters, page: filters.page + 1 })}>
            Next <Icon name="arrow-right" size={16} />
          </a>
        {/if}
      </nav>
    {/if}
  </main>
</div>
