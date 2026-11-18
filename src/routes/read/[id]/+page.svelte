<script lang="ts">
import { enhance } from "$app/forms";
import { afterNavigate, beforeNavigate, invalidate } from "$app/navigation";
import { tick } from "svelte";
import BookmarkActions from "#lib/BookmarkActions.svelte";
import ThemeToggle from "#lib/ThemeToggle.svelte";
import ShortcutHelp from "#lib/ShortcutHelp.svelte";
import Icon from "#lib/Icon.svelte";
import { bookmarkTitle } from "#lib/bookmark-title.ts";
import { minimumReadingOffset, readingOffset } from "#lib/reading-progress.ts";
import { libraryUrl } from "#lib/library-url.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let bookmark = $derived(data.bookmark);
let article = $derived(data.article);
let displayTitle = $derived(
  bookmarkTitle(data.historical ? article.title : bookmark.title, bookmark.url),
);
let originalView = $derived(
  article.has_original && !data.cleanView && !data.comparison,
);
let viewParams = $derived(readerParams());
let toggleParams = $derived(
  readerParams({ clean: originalView, compare: null }),
);
let older = $derived(
  data.versions.find(({ version }) =>
    data.selected !== null && version < data.selected
  ),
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

function readerParams({
  version = data.historical || data.comparison ? data.selected : null,
  compare = data.comparison?.previous ?? null,
  clean = data.cleanView,
}: { version?: number | null; compare?: number | null; clean?: boolean } = {}) {
  const params = new URLSearchParams({ from: data.back });
  if (version !== null) params.set("version", String(version));
  if (compare !== null) params.set("compare", String(compare));
  if (clean) params.set("style", "reader");
  return params;
}
let progressVersion = $derived(
  !originalView && !data.historical && !data.comparison &&
    article.article_html &&
    !bookmark.read_at && !bookmark.archived_at && !bookmark.trashed_at
    ? data.selected
    : null,
);
let pendingPosition:
  | { id: string; version: number; offset: number }
  | undefined;
let positionTimer: ReturnType<typeof setTimeout> | undefined;
let lastPosition = "";

function flushPosition(refresh = false) {
  clearTimeout(positionTimer);
  const position = pendingPosition;
  pendingPosition = undefined;
  if (!position) return;
  void fetch(`/read/${position.id}/progress`, {
    method: "POST",
    body: new URLSearchParams({
      version: String(position.version),
      offset: String(position.offset),
    }),
    keepalive: true,
  }).then((response) => {
    if (response.ok && refresh) return invalidate("app:library");
  }).catch(() => {});
}

function trackPosition() {
  if (!progressVersion) return;
  const offset = readingOffset(Math.round(window.scrollY));
  if (offset === null) {
    if (window.scrollY < minimumReadingOffset) {
      clearTimeout(positionTimer);
      pendingPosition = undefined;
      lastPosition = "";
    }
    return;
  }
  const key = `${bookmark.id}:${progressVersion}:${offset}`;
  if (lastPosition === key) return;
  lastPosition = key;
  pendingPosition = { id: bookmark.id, version: progressVersion, offset };
  clearTimeout(positionTimer);
  positionTimer = setTimeout(() => flushPosition(), 400);
}

beforeNavigate(() => flushPosition(true));
afterNavigate(async () => {
  const id = bookmark.id;
  const version = progressVersion;
  const offset = data.resumeOffset;
  if (!offset || !version) return;
  await tick();
  if (
    id !== bookmark.id || version !== progressVersion ||
    offset !== data.resumeOffset
  ) return;
  window.scrollTo(0, offset);
  lastPosition = `${id}:${version}:${Math.round(window.scrollY)}`;
});

let working = $derived(
  !bookmark.trashed_at &&
    (bookmark.capture_state === "pending" ||
      bookmark.capture_state === "fetching"),
);
const backLabels: Record<string, string> = {
  queue: "Read later",
  archive: "Archived",
  trash: "Trash",
};
let backLabel = $derived(
  backLabels[new URLSearchParams(data.back.slice(2)).get("view") || ""] ||
    "Library",
);
let action = $derived(bookmark.read_at ? "Mark unread" : "Mark read");
let fromQueue = $derived(
  backLabel === "Read later" && !bookmark.read_at && !bookmark.archived_at,
);
let tagOverride = $state<{ id: string; value: string } | undefined>();
let tagDraft = $derived(
  tagOverride?.id === bookmark.id
    ? tagOverride.value
    : form && "tags" in form
    ? form.tags ?? bookmark.tags.join(", ")
    : bookmark.tags.join(", "),
);
let newTag = $state("");
let detailsOpen = $state(false);
let backLink: HTMLAnchorElement;
let originalLink: HTMLAnchorElement;
let stateButton = $state<HTMLButtonElement>();
let changingState = $state(false);
let readerLayout: HTMLDivElement;
const shortcuts = {
  m: () => {
    if (!stateButton || stateButton.disabled) return false;
    stateButton.click();
  },
  o: () => originalLink.click(),
  Escape: () => {
    const menu = readerLayout.querySelector<HTMLDetailsElement>(
      ".bookmark-details[open], .bookmark-actions[open]",
    );
    if (menu) {
      menu.open = false;
      menu.querySelector("summary")?.focus();
    } else {
      backLink.click();
    }
  },
};

$effect(() => {
  if (form?.error) detailsOpen = true;
});

function appendTag() {
  const tag = newTag.trim();
  if (!tag) return;
  const tags = tagDraft.split(",").map((value) => value.trim().toLowerCase());
  if (!tags.includes(tag.toLowerCase())) {
    tagOverride = {
      id: bookmark.id,
      value: tagDraft ? `${tagDraft}, ${tag}` : tag,
    };
  }
  newTag = "";
}
</script>

<svelte:window onscroll={trackPosition} onpagehide={() => flushPosition()} />

<svelte:head>
  <title>{displayTitle} · Bookmarkable</title>
</svelte:head>

<a class="skip-link" href="#article">Skip to article</a>
<div class="reading-layout" class:original-view={originalView}
  bind:this={readerLayout}>
<div class="reader-bar">
  <a class="reader-back" href={data.back} bind:this={backLink}>
    <Icon name="arrow-left" size={18} />
    <span>{backLabel}</span>
  </a>
  <div class="reader-actions">
    <ThemeToggle compact />
    <ShortcutHelp actions={shortcuts} />
    {#if article.has_original && !data.comparison}
      <a class="button quiet" href={`?${toggleParams}`} onclick={() => detailsOpen = false}>
        {originalView ? "Reader view" : "Original layout"}
      </a>
    {/if}
    <a class="button quiet original" bind:this={originalLink} href={bookmark.url} target="_blank" aria-label="Open original"
      rel="noreferrer">
      <Icon name="external" size={16} /> <span>Open original</span>
    </a>
    {#if !bookmark.trashed_at}
    <form
      method="POST"
      action={`?/state&${viewParams}`}
      use:enhance={() => {
        changingState = true;
        return async ({ update }) => {
          try {
            await update();
          } finally {
            changingState = false;
          }
        };
      }}
    >
      <button name="state" value={bookmark.read_at ? "unread" : "read"}
        class="button primary" bind:this={stateButton} disabled={changingState}><Icon name={bookmark.read_at ? "clock" : "check"} size={16} /> {action}</button>
      {#if fromQueue}
        <button name="state" value="next" class="button quiet" disabled={changingState}
          aria-label="Mark read and open next">Read &amp; next <Icon name="arrow-right" size={15} /></button>
      {/if}
    </form>
    {#if originalView}
      {@render bookmarkDetails()}
    {/if}
    {/if}
  </div>
</div>

<div class="reader-history">
  <div class="reader-dates">
    {#if bookmark.trashed_at}
      <span>In Trash</span>
    {:else if bookmark.archived_at}
      <span>Archived</span>
    {/if}
    <span>Added <time datetime={bookmark.saved_at.toISOString()}>{date.format(bookmark.saved_at)}</time></span>
    {#if bookmark.last_checked_at}
      <span title={bookmark.last_checked_at.toISOString()}>
        Checked <time datetime={bookmark.last_checked_at.toISOString()}>{dateTime.format(bookmark.last_checked_at)} UTC</time>
      </span>
    {/if}
    <span class="reader-feedback" role="status">
      {#if working}Refreshing…
      {:else if bookmark.capture_state === "unavailable" && data.versions.length}Refresh failed
      {:else if bookmark.last_check_changed === false}No changes
      {:else if bookmark.last_check_changed && (bookmark.latest_version ?? 0) > 1}
        Version {bookmark.latest_version} saved
      {/if}
    </span>
  </div>

  <div class="history-actions">
    {#if !bookmark.trashed_at}
      <form method="POST" action={`?/capture&${viewParams}`} use:enhance>
        <button class="button quiet" disabled={working}>Refresh article</button>
      </form>
    {/if}
    <BookmarkActions id={bookmark.id} archived={Boolean(bookmark.archived_at)}
      trashed={Boolean(bookmark.trashed_at)} action={`?/lifecycle&${viewParams}`} from={data.back} />
    {#if data.versions.length > 1}
      <form class="version-form" method="GET">
        <input type="hidden" name="from" value={data.back}>
        {#if data.cleanView}<input type="hidden" name="style" value="reader">{/if}
        <label for="article-version">Version</label>
        <select id="article-version" name="version" value={data.historical || data.comparison ? String(data.selected) : ""}>
          {#each data.versions as version (version.version)}
            <option value={version.version === bookmark.latest_version && !data.comparison ? "" : String(version.version)}>
              {version.version === bookmark.latest_version ? `Latest · v${version.version}` : `v${version.version}`}
              {version.captured_at ? ` · ${dateTime.format(version.captured_at)} UTC` : " · Original capture"}
            </option>
          {/each}
        </select>
        <button class="button quiet">View</button>
      </form>

      {#if older && !data.comparison}
        <a class="button quiet" href={`?${readerParams({ version: data.selected, compare: older.version })}`}>Compare versions</a>
      {:else if data.comparison}
        <form class="version-form" method="GET">
          <input type="hidden" name="from" value={data.back}>
          <input type="hidden" name="version" value={data.selected}>
          {#if data.cleanView}<input type="hidden" name="style" value="reader">{/if}
          <label for="compare-version">Compare with</label>
          <select id="compare-version" name="compare" value={String(data.comparison.previous)}>
            {#each data.versions.filter(({ version }) => version < (data.selected ?? 0)) as version (version.version)}
              <option value={String(version.version)}>v{version.version}</option>
            {/each}
          </select>
          <button class="button quiet">Compare</button>
        </form>
        <a class="button quiet" href={`?${readerParams({ compare: null })}`}>Back to article</a>
      {/if}
    {/if}
  </div>
</div>

{#if data.comparison}
  <main class="reader" id="article">
    <header class="reader-heading">
      <h1>Version {data.comparison.previous} → {data.selected}</h1>
    </header>
    {#if data.comparison.matches}
      <p>The text matches. These versions differ in formatting or other markup.</p>
    {:else if data.comparison.changes}
      <p class="diff-key"><del>Removed</del> <ins>Added</ins></p>
      <p class="article-diff">{#each data.comparison.changes as change}{#if change.added}<ins>{change.value}</ins>{:else if change.removed}<del>{change.value}</del>{:else}{change.value}{/if}{/each}</p>
    {:else}
      <p>The changes are too extensive for an inline comparison.</p>
      <a href={`?${readerParams({ version: data.comparison.previous, compare: null })}`}>Open version {data.comparison.previous}</a>
    {/if}
  </main>
{:else if originalView}
  <main class="original-page" id="article">
    <h1 class="visually-hidden">{displayTitle}</h1>
    {#if form?.message}<p class="visually-hidden" role="status">{form.message}</p>{/if}
    <iframe
      title={`Original layout of ${displayTitle}`}
      src={`/read/${bookmark.id}/original?version=${data.selected}`}
      sandbox="allow-popups allow-popups-to-escape-sandbox"
      referrerpolicy="no-referrer"
    ></iframe>
  </main>
{:else}
<main class="reader" id="article">
  {#if form?.message}<p class="visually-hidden" role="status">{form.message}</p>{/if}
  <header class="reader-heading">
    <p class="bookmark-meta">
      <span>{bookmark.domain}</span>
      {#if article.byline}<span aria-hidden="true">·</span><span>{article.byline}</span>{/if}
    </p>
    <h1>{displayTitle}</h1>
    {#if bookmark.tags.length}
      <ul class="tags reader-tags" aria-label="Tags">
        {#each bookmark.tags as tag (tag)}
          <li><a href={libraryUrl({ tag })}>{tag}</a></li>
        {/each}
      </ul>
    {/if}
  </header>

  {#if article.article_html}
    <article class="article-body" aria-label={displayTitle}>
      <!-- Article HTML is sanitized by the server before storage. -->
      {@html article.article_html}
    </article>
  {:else}
    <div class="reader-status" role="status">
      <Icon name={working ? "clock" : "link"} size={22} />
      {#if working}
        <p>Preparing the article…</p>
      {:else}
        <p>A readable copy is unavailable. <a href={bookmark.url} target="_blank" rel="noreferrer">Open the original</a>.</p>
      {/if}
    </div>
  {/if}

  {#if !bookmark.trashed_at}{@render bookmarkDetails()}{/if}
</main>
{/if}
</div>

{#snippet bookmarkDetails()}
  <details class="bookmark-details" bind:open={detailsOpen}>
  <summary class:button={originalView} class:quiet={originalView}
    title={originalView ? "Tags and notes" : undefined}>
      {#if originalView}<Icon name="bookmark" size={15} />{/if}
      <span>Tags and notes</span>
    </summary>
  <form method="POST" action={`?/details&${viewParams}`}
    use:enhance={() => async ({ result, update }) => {
        await update({ reset: false });
        if (result.type === "success") tagOverride = undefined;
      }}
  >
      {#if form?.error}
        <p class="status failure" role="alert">{form.error}</p>
      {/if}
      <label for="bookmark-title">Title</label>
      <input id="bookmark-title" name="title" maxlength="500"
        placeholder={article.title === bookmark.url ? displayTitle : article.title}
        value={form && "title" in form ? form.title : bookmark.title_override ?? ""}>
      <label for="tags">Tags <span>Separate tags with commas</span></label>
      <input id="tags" name="tags" value={tagDraft}
        oninput={(event) => tagOverride = { id: bookmark.id, value: event.currentTarget.value }}
        maxlength="800">
      {#if data.suggestedTags.length}
        <div class="tag-suggest">
          <label class="visually-hidden" for="existing-tag">Find an existing tag</label>
          <input
            id="existing-tag"
            list="existing-tags"
            bind:value={newTag}
            maxlength="40"
            placeholder="Find an existing tag"
            onkeydown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                appendTag();
              }
            }}
          >
          <datalist id="existing-tags">
            {#each data.suggestedTags as tag (tag)}<option value={tag}></option>{/each}
          </datalist>
          <button type="button" class="button quiet" onclick={appendTag}>Add tag</button>
        </div>
      {/if}
      <label for="notes">Notes</label>
      <textarea
        id="notes"
        name="notes"
        rows="4"
        maxlength="8000"
        value={form && "notes" in form ? form.notes : bookmark.notes}
      ></textarea>
      <button class="button primary">Save details</button>
    </form>
</details>
{/snippet}
