<script lang="ts">
import { enhance } from "$app/forms";
import { afterNavigate, beforeNavigate, goto } from "$app/navigation";
import { onDestroy } from "svelte";
import { saveInput } from "#lib/bookmark-input.ts";
import BookmarkActions from "#lib/BookmarkActions.svelte";
import ThemeToggle from "#lib/ThemeToggle.svelte";
import Icon from "#lib/Icon.svelte";
import {
  libraryQuery,
  libraryUrl,
  snippetEnd,
  snippetStart,
} from "#lib/library-url.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let saving = $state(false);
let validationError = $state("");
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
let searchValue = $derived(searchDraft ?? filters.query);
let searchTimer: ReturnType<typeof setTimeout> | undefined;
let startingSearch = false;
let searchNavigation: symbol | undefined;
let searchRevision = 0;

function clearSearchTimer() {
  clearTimeout(searchTimer);
  searchTimer = undefined;
}

beforeNavigate(() => {
  if (!startingSearch) {
    searchNavigation = undefined;
    clearSearchTimer();
  }
});

afterNavigate(() => {
  if (!searchNavigation) searchDraft = undefined;
});

onDestroy(clearSearchTimer);

async function updateSearch(tag = filters.tag) {
  clearSearchTimer();
  const query = libraryQuery(searchValue);
  if (query === filters.query && tag === filters.tag && !searchNavigation) {
    return;
  }
  const revision = searchRevision;
  const token = searchNavigation = Symbol();
  startingSearch = true;
  const navigation = goto(libraryUrl({ view: filters.view, query, tag }), {
    replace: tag === filters.tag,
    reset: false,
  });
  startingSearch = false;
  try {
    await navigation;
    if (
      searchNavigation === token && searchRevision === revision &&
      filters.query === query && filters.tag === tag
    ) searchDraft = undefined;
  } finally {
    if (searchNavigation === token) searchNavigation = undefined;
  }
}

function typeSearch(value: string) {
  searchDraft = value;
  searchRevision += 1;
  clearSearchTimer();
  searchTimer = setTimeout(() => void updateSearch(), 280);
}

let bookmarklet = $derived(
  `javascript:(()=>{const p=new URLSearchParams({url:location.href,title:document.title.slice(0,500)});window.open(${
    JSON.stringify(data.origin + "/capture#")
  }+p,"bookmarkable-capture","popup,noopener,noreferrer,width=460,height=260")})()`,
);

const date = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function readUrl(id: string) {
  return `/read/${id}${
    activeUrl === "/" ? "" : `?${new URLSearchParams({ from: activeUrl })}`
  }`;
}

function actionUrl(name: string) {
  return `?/${name}${
    activeUrl.startsWith("/?") ? `&${activeUrl.slice(2)}` : ""
  }`;
}
</script>

<svelte:head>
  <title>{title} · Bookmarkable</title>
  <meta name="description"
    content="Your private library for bookmarks and saved articles.">
</svelte:head>

<a class="skip-link" href="#library">Skip to content</a>
<div class="app-shell">
  <aside class="sidebar">
    <a class="brand" href="/">
      <span class="brand-icon"><Icon name="bookmark" size={18} /></span>
      <span>Bookmarkable</span>
    </a>

    <nav aria-label="Library" class="nav">
      <a
        class:active={filters.view === "library"}
        aria-current={filters.view === "library" ? "page" : undefined}
        href={libraryUrl({ ...filters, view: "library", page: 1 })}
      ><Icon name="book" size={17} /> Library</a>
      <a
        class:active={filters.view === "queue"}
        aria-current={filters.view === "queue" ? "page" : undefined}
        href={libraryUrl({ ...filters, view: "queue", page: 1 })}
      ><Icon name="clock" size={17} /> Read later</a>
      <a class:active={filters.view === "archive"}
        aria-current={filters.view === "archive" ? "page" : undefined}
        href={libraryUrl({view: "archive"})}><Icon name="bookmark" size={17} /> Archived</a>
      <a class:active={filters.view === "trash"}
        aria-current={filters.view === "trash" ? "page" : undefined}
        href={libraryUrl({view: "trash"})}>Trash</a>
    </nav>

    <details class="bookmarklet">
      <summary><Icon name="link" size={16} /> Browser bookmarklet</summary>
      <p>Drag this link to your bookmarks bar. Click it on a page to save it.</p>
      <a class="button quiet" href={bookmarklet}
        onclick={(event) => event.preventDefault()}>
        <Icon name="bookmark" size={15} /> Save to Bookmarkable
      </a>
    </details>
    <ThemeToggle />
  </aside>

  <main class="library" id="library">
    <header class="library-heading">
      <h1>{title}</h1>
      {#if filters.view === "trash"}
        <p>Items are permanently deleted 24 hours after they’re moved to Trash.</p>
        <form method="POST" action="?/emptyTrash" use:enhance>
          <button class="button quiet">Empty trash</button>
        </form>
      {/if}
    </header>

    {#if filters.view === "library" || filters.view === "queue"}
    <form
      method="POST"
      action={actionUrl("save")}
      class="save-form"
      use:enhance={({ formData, cancel, formElement }) => {
        validationError = "";
        const result = saveInput.safeParse({ url: formData.get("url") });
        if (!result.success) {
          validationError = result.error.issues[0].message;
          formElement.querySelector("input")?.focus();
          cancel();
          return;
        }
        saving = true;
        return async ({ update }) => {
          try {
            await update();
          } finally {
            saving = false;
          }
        };
      }}
    >
      <label class="visually-hidden" for="save-url">URL to save</label>
      <div class="input-group">
        <Icon name="link" size={18} />
        <input
          id="save-url"
          name="url"
          type="url"
          value={form && "input" in form ? form.input : ""}
          placeholder="Paste a link to save"
          maxlength="4096"
          required
          oninput={() => validationError = ""}
        >
      </div>
      <button class="button primary" disabled={saving}>
        <Icon name="plus" size={17} /> {saving ? "Saving…" : "Save link"}
      </button>
    </form>
    {#if validationError || form?.error}
      <p class="status failure" role="alert">{validationError || form?.error}</p>
    {:else if form?.message}
      <p class="status" role="status">
        {form.message}
        {#if form.savedId}<a href={readUrl(form.savedId)}>View bookmark</a>{/if}
      </p>
    {/if}
    {:else if form?.error}
      <p class="status failure" role="alert">{form.error}</p>
    {/if}

    <form method="GET" action="/" class="search-form" role="search"
      onsubmit={(event) => {
        event.preventDefault();
        const tag = new FormData(event.currentTarget).get("tag");
        void updateSearch(typeof tag === "string" ? tag : "");
      }}
    >
      {#if filters.view !== "library"}<input type="hidden" name="view" value={filters.view}>{/if}
      <label class="visually-hidden" for="search">Search bookmarks</label>
      <div class="input-group">
        <Icon name="search" size={18} />
        <input
          id="search"
          name="q"
          type="search"
          maxlength="300"
          value={searchValue}
          oninput={(event) => {
            if (!(event instanceof InputEvent && event.isComposing)) {
              typeSearch(event.currentTarget.value);
            }
          }}
          oncompositionstart={clearSearchTimer}
          oncompositionend={(event) => typeSearch(event.currentTarget.value)}
          placeholder="Search titles, notes, and article text"
        >
      </div>
      {#if data.tags.length > 0 && filters.view !== "trash"}
        <label class="visually-hidden" for="tag">Filter by tag</label>
        <select id="tag" name="tag" value={filters.tag}
          onchange={(event) => void updateSearch(event.currentTarget.value)}>
          <option value="">All tags</option>
          {#each data.tags as tag (tag)}<option value={tag}>{tag}</option>{/each}
        </select>
      {/if}
      <button class="button quiet">Search</button>
    </form>

    {#if filters.query || filters.tag}
      <div class="filter-summary" aria-live="polite">
        <span>Results{filters.query ? ` for “${filters.query}”` : ""}{filters.tag ? ` in ${filters.tag}` : ""}</span>
        <a href={libraryUrl({ view: filters.view })}>Clear filters</a>
      </div>
    {/if}

    {#if data.bookmarks.length}
      <ul class="bookmark-list" aria-label="Bookmarks">
        {#each data.bookmarks as bookmark (bookmark.id)}
          <li class="bookmark-row" class:with-thumbnail={Boolean(bookmark.thumbnail_url)}>
            {#if bookmark.thumbnail_url}
              {#key bookmark.thumbnail_url}
              <img class="bookmark-thumbnail" src={bookmark.thumbnail_url} alt="" width="64" height="48"
                loading="lazy" decoding="async" referrerpolicy="no-referrer"
                onerror={(event) => event.currentTarget.setAttribute("hidden", "")}>
              {/key}
            {/if}
            <div class="bookmark-content">
              <div class="bookmark-meta">
                <span>{bookmark.domain}</span>
                <span aria-hidden="true">·</span>
                <time datetime={bookmark.saved_at.toISOString()}>Added {date.format(bookmark.saved_at)}</time>
                {#if bookmark.trashed_at}
                  <span aria-hidden="true">·</span>
                  <time datetime={bookmark.trashed_at.toISOString()}>Trashed {date.format(bookmark.trashed_at)}</time>
                {:else if bookmark.archived_at}
                  <span aria-hidden="true">·</span><span class="bookmark-archived">Archived</span>
                {/if}
                {#if !bookmark.trashed_at && (bookmark.capture_state === "pending" || bookmark.capture_state === "fetching")}
                  <span aria-hidden="true">·</span><span>Preparing reader…</span>
                {/if}
              </div>
              <h2><a href={readUrl(bookmark.id)} title={bookmark.title}>{bookmark.title}</a></h2>
              {#if bookmark.snippet}
                <p class="excerpt">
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
                    <li><a href={libraryUrl({ ...filters, tag, page: 1 })}>{tag}</a></li>
                  {/each}
                </ul>
              {/if}
            </div>
            <div class="row-action">
            {#if !bookmark.trashed_at}
            <form method="POST" action={actionUrl("state")} use:enhance>
              <input type="hidden" name="id" value={bookmark.id}>
              <input type="hidden" name="state" value={bookmark.read_at ? "unread" : "read"}>
              <input type="hidden" name="from" value={activeUrl}>
              <button
                class="button icon-only"
                title={bookmark.read_at ? "Mark unread" : "Mark read"}
                aria-label={`${bookmark.read_at ? "Mark unread" : "Mark read"}: ${bookmark.title}`}
              ><Icon name={bookmark.read_at ? "clock" : "check"} size={18} /></button>
            </form>
            {/if}
            <BookmarkActions id={bookmark.id} archived={Boolean(bookmark.archived_at)}
              trashed={Boolean(bookmark.trashed_at)} action={actionUrl("lifecycle")} from={activeUrl} />
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <section class="empty" aria-label="Library status">
        <span class="empty-icon">
          <Icon name={filters.query || filters.tag ? "search" : filters.view === "queue" ? "clock" : "bookmark"} size={24} />
        </span>
        <h2>
          {filters.query || filters.tag
            ? "No matching bookmarks"
            : filters.view === "queue"
            ? "You’re all caught up"
            : filters.view === "archive"
            ? "No archived bookmarks"
            : filters.view === "trash"
            ? "Trash is empty"
            : "No bookmarks yet"}
        </h2>
        {#if filters.query || filters.tag}
          <p>Try a different search or clear your filters.</p>
        {:else if filters.view === "queue"}
          <a href="/">Browse the library <Icon name="arrow-right" size={15} /></a>
        {:else if filters.view === "library"}
          <p>Paste a link above to save your first article.</p>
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
