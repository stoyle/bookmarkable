<script lang="ts">
import { enhance } from "$app/forms";
import { invalidate } from "$app/navigation";
import { page } from "$app/state";
import { saveInput } from "#lib/bookmark-input.ts";
import Icon from "#lib/Icon.svelte";
import { libraryUrl, snippetEnd, snippetStart } from "#lib/library-url.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let saving = $state(false);
let validationError = $state("");
let filters = $derived(data.filters);
let activeUrl = $derived(libraryUrl(filters));
let bookmarklet = $derived(
  `javascript:(()=>{const p=new URLSearchParams({url:location.href,title:document.title.slice(0,500)});window.open(${
    JSON.stringify(data.origin + "/capture#")
  }+p,"bookmarkable-capture","popup,noopener,noreferrer,width=460,height=260")})()`,
);

$effect(() => {
  if (
    !data.bookmarks.some(({ capture_state }) =>
      ["pending", "fetching"].includes(capture_state)
    )
  ) {
    return;
  }
  const timer = window.setInterval(() => void invalidate("app:library"), 3000);
  return () => window.clearInterval(timer);
});

const date = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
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
  <title>{filters.queue ? "Read later" : "Library"} · Bookmarkable</title>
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
        class:active={!filters.queue}
        aria-current={!filters.queue ? "page" : undefined}
        href={libraryUrl({ ...filters, queue: false, page: 1 })}
      ><Icon name="book" size={17} /> Library</a>
      <a
        class:active={filters.queue}
        aria-current={filters.queue ? "page" : undefined}
        href={libraryUrl({ ...filters, queue: true, page: 1 })}
      ><Icon name="clock" size={17} /> Read later</a>
    </nav>

    <details class="bookmarklet">
      <summary><Icon name="link" size={16} /> Browser bookmarklet</summary>
      <p>Drag this link to your bookmarks bar. Click it on a page to save it.</p>
      <a class="button quiet" href={bookmarklet}
        onclick={(event) => event.preventDefault()}>
        <Icon name="bookmark" size={15} /> Save to Bookmarkable
      </a>
    </details>
  </aside>

  <main class="library" id="library">
    <header class="library-heading">
      <h1>{filters.queue ? "Read later" : "Your library"}</h1>
    </header>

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

    <form method="GET" action="/" class="search-form" role="search">
      {#if filters.queue}<input type="hidden" name="view" value="queue">{/if}
      <label class="visually-hidden" for="search">Search bookmarks</label>
      <div class="input-group">
        <Icon name="search" size={18} />
        <input
          id="search"
          name="q"
          type="search"
          maxlength="300"
          value={filters.query}
          placeholder="Search titles, notes, and article text"
        >
      </div>
      {#if data.tags.length > 0}
        <label class="visually-hidden" for="tag">Filter by tag</label>
        <select id="tag" name="tag" value={filters.tag}>
          <option value="">All tags</option>
          {#each data.tags as tag (tag)}<option value={tag}>{tag}</option>{/each}
        </select>
      {/if}
      <button class="button quiet">Search</button>
    </form>

    {#if filters.query || filters.tag}
      <div class="filter-summary">
        <span>Results{filters.query ? ` for “${filters.query}”` : ""}{filters.tag ? ` in ${filters.tag}` : ""}</span>
        <a href={libraryUrl({ queue: filters.queue })}>Clear filters</a>
      </div>
    {/if}

    {#if data.bookmarks.length}
      <ul class="bookmark-list" aria-label="Bookmarks">
        {#each data.bookmarks as bookmark (bookmark.id)}
          <li class="bookmark-row">
            <div class="bookmark-content">
              <div class="bookmark-meta">
                <span>{bookmark.domain}</span>
                <span aria-hidden="true">·</span>
                <time datetime={bookmark.saved_at.toISOString()}>{date.format(bookmark.saved_at)}</time>
                {#if bookmark.capture_state === "pending" || bookmark.capture_state === "fetching"}
                  <span aria-hidden="true">·</span><span>Preparing reader…</span>
                {/if}
              </div>
              <h2><a href={readUrl(bookmark.id)}>{bookmark.title}</a></h2>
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
            <form method="POST" action={actionUrl("state")} use:enhance class="row-action">
              <input type="hidden" name="id" value={bookmark.id}>
              <input type="hidden" name="state" value={bookmark.read_at ? "unread" : "read"}>
              <input type="hidden" name="from" value={activeUrl}>
              <button
                class="button icon-only"
                title={bookmark.read_at ? "Mark unread" : "Mark read"}
                aria-label={`${bookmark.read_at ? "Mark unread" : "Mark read"}: ${bookmark.title}`}
              ><Icon name={bookmark.read_at ? "clock" : "check"} size={18} /></button>
            </form>
          </li>
        {/each}
      </ul>
    {:else}
      <section class="empty" aria-label="Library status">
        <span class="empty-icon">
          <Icon name={filters.query || filters.tag ? "search" : filters.queue ? "clock" : "bookmark"} size={24} />
        </span>
        <h2>
          {filters.query || filters.tag
            ? "No matching bookmarks"
            : filters.queue
            ? "You’re all caught up"
            : "No bookmarks yet"}
        </h2>
        {#if filters.query || filters.tag}
          <p>Try a different search or clear your filters.</p>
        {:else if filters.queue}
          <a href="/">Browse the library <Icon name="arrow-right" size={15} /></a>
        {:else}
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
