<script lang="ts">
import { enhance, type SubmitFunction } from "$app/forms";
import ChoicePicker from "#lib/ChoicePicker.svelte";
import { matchesFeedSubscription } from "#lib/feed-folder.ts";
import { getFeedRefresh } from "#lib/feed-refresh-context.ts";
import Icon from "#lib/Icon.svelte";
import { dismissiblePopup } from "#lib/popup-dismissal.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let query = $state("");
let selection: string[] = $state([]);
let destination = $state("unfiled");
let moving = $state(false);

let destinations = $derived([
  { value: "unfiled", label: "Unfiled" },
  ...data.folders.map(({ id, name }) => ({ value: id, label: name })),
]);
let names = $derived(
  new Map(destinations.map(({ value, label }) => [value, label])),
);
let subscriptions = $derived(data.subscriptions.map((feed) => ({
  ...feed,
  title: feed.title || new URL(feed.url).hostname,
  folder: names.get(feed.folder_id ?? "unfiled") ?? "Unfiled",
})));
let visibleIds = $derived(
  new Set(
    subscriptions.filter((feed) =>
      matchesFeedSubscription(feed, feed.folder, query)
    ).map(({ id }) => id),
  ),
);
let selectedCount = $derived(
  subscriptions.filter(({ id }) => selection.includes(id)).length,
);
let folderSizes = $derived.by(() => {
  const counts = new Map<string, number>();
  for (const { folder_id } of subscriptions) {
    if (folder_id) counts.set(folder_id, (counts.get(folder_id) ?? 0) + 1);
  }
  return counts;
});

const feedRefresh = getFeedRefresh();
$effect(() => {
  if (!names.has(destination)) destination = "unfiled";
});

const move: SubmitFunction = ({ cancel }) => {
  if (moving || selectedCount === 0) {
    cancel();
    return;
  }
  moving = true;
  return async ({ result, update }) => {
    try {
      await update({ reset: false });
      if (result.type === "success") selection = [];
    } finally {
      moving = false;
    }
  };
};

function focusUnsubscribeConfirmation(
  event: ToggleEvent & { currentTarget: HTMLDetailsElement },
) {
  if (event.currentTarget.open) {
    event.currentTarget.querySelector("button")?.focus();
  }
}

function cancelUnsubscribe(
  event: MouseEvent & { currentTarget: HTMLButtonElement },
) {
  const confirmation = event.currentTarget.closest("details");
  if (!confirmation) return;
  confirmation.open = false;
  confirmation.querySelector("summary")?.focus();
}
</script>

<svelte:head>
  <title>Manage feeds · Bookmarkable</title>
</svelte:head>

<main class="library manage-feeds">
  <a class="button quiet" href="/feeds"><Icon name="arrow-left" size={16} /> Back to Feeds</a>
  <header class="library-title page-title">
    <h1>Manage feeds</h1>
    <a class="button quiet" href="/feeds/popular"><Icon name="rss" size={16} /> Browse popular feeds</a>
  </header>

  {#if form?.error}<p class="status failure" role="alert">{form.error}</p>
  {:else if form?.message}<p class="status" role="status">{form.message}</p>{/if}

  <div class="manage-layout">
    <section class="subscriptions" aria-labelledby="subscriptions-heading">
      <div class="section-heading">
        <h2 id="subscriptions-heading">Subscriptions</h2>
        <a class="button quiet folder-jump" href="#feed-folders">Folders</a>
      </div>
      {#if subscriptions.length}
        <label class="feed-search">
          <Icon name="search" size={18} />
          <span class="visually-hidden">Search subscriptions</span>
          <input type="search" placeholder="Find a feed or folder" bind:value={query} />
        </label>
        <form id="move-feeds" method="POST" action="?/move" class="move-bar" use:enhance={move}>
          <span class="selection-status" role="status">
            {selectedCount ? `${selectedCount} selected` : "Select feeds to move"}
            {#if selectedCount}
              <button class="button quiet clear-selection" type="button" onclick={() => selection = []}
                disabled={moving}>Clear</button>
            {/if}
          </span>
          <div class="move-actions">
            <ChoicePicker name="folder" label="Destination folder" options={destinations}
              bind:value={destination} disabled={moving}
              searchPlaceholder={destinations.length > 8 ? "Find a folder" : undefined} />
            <button class="button primary" disabled={moving} aria-disabled={moving || selectedCount === 0}>
              {moving ? "Moving…" : "Move selected"}
            </button>
          </div>
        </form>
        {#if query.trim()}
          <p class="search-count" role="status">
            {#if visibleIds.size}
              Showing {visibleIds.size} of {subscriptions.length} feeds
            {:else}
              No feeds match your search.
            {/if}
          </p>
        {/if}
        <ul class="feed-list">
          {#each subscriptions as feed (feed.id)}
            {@const lastCheck = feed.last_checked_at ?? feed.refreshed_at}
            <li class:selected={selection.includes(feed.id)} hidden={!visibleIds.has(feed.id)}>
              <label class="feed-select">
                <input type="checkbox" form="move-feeds" name="feed" value={feed.id}
                  bind:group={selection} aria-label={`Select ${feed.title} to move`}>
              </label>
              <div class="feed-identity">
                <a class="feed-title" href={`/feeds?feed=${feed.id}`}>{feed.title}</a>
                <div class="feed-meta">
                  <span>{feed.folder}</span>
                  <span>{feed.items} {feed.items === 1 ? "item" : "items"}</span>
                  <span class:has-unread={feed.unread > 0}>{feed.unread} unread</span>
                  {#if feed.refresh_error}<span class="feed-failure">Refresh failed</span>{/if}
                </div>
              </div>
              <details class="feed-details" use:dismissiblePopup>
                <summary class="button quiet icon-only" aria-label={`Feed details for ${feed.title}`} title="Feed details">
                  <Icon name="more" size={18} />
                </summary>
                <div class="detail-panel">
                  <strong>{feed.title}</strong>
                  {#if feed.description}<p>{feed.description}</p>{/if}
                  <dl>
                    <dt>Feed URL</dt>
                    <dd>{feed.url}</dd>
                    <dt>Last checked</dt>
                    <dd>
                      {#if lastCheck}
                        <time datetime={lastCheck.toISOString()}>{feedRefresh.formatDate(lastCheck)}</time>
                      {:else}
                        Waiting for the first check
                      {/if}
                    </dd>
                    {#if feed.refresh_error}
                      <dt>Refresh error</dt>
                      <dd>{feed.refresh_error}</dd>
                      {#if feed.refreshed_at}
                        <dt>Last successful check</dt>
                        <dd><time datetime={feed.refreshed_at.toISOString()}>{feedRefresh.formatDate(feed.refreshed_at)}</time></dd>
                      {/if}
                    {/if}
                  </dl>
                  <div class="detail-actions">
                    {#if feed.website_url}
                      <a class="button quiet" href={feed.website_url} target="_blank" rel="noreferrer">
                        <Icon name="external" size={14} /> Open website
                      </a>
                    {/if}
                    <details class="remove-feed" use:dismissiblePopup ontoggle={focusUnsubscribeConfirmation}>
                      <summary class="button quiet" aria-label={`Unsubscribe from ${feed.title}`}>Unsubscribe</summary>
                      <form method="POST" action="?/unsubscribe" use:enhance>
                        <input type="hidden" name="feed" value={feed.id}>
                        <p>Unsubscribing removes this feed and its items from Feeds. Saved bookmarks stay in your library.</p>
                        <div class="utility-nav">
                          <button class="button quiet" type="button" onclick={cancelUnsubscribe}>Cancel</button>
                          <button class="button quiet destructive">Confirm unsubscribe</button>
                        </div>
                      </form>
                    </details>
                  </div>
                </div>
              </details>
            </li>
          {/each}
        </ul>
        <p class="feed-check-schedule"><Icon name="clock" size={15} /> Automatic checks run about every 15 minutes while a signed-in Bookmarkable tab is visible.</p>
      {:else}
        <p class="empty-note">No feeds followed yet.</p>
      {/if}
    </section>

    <section id="feed-folders" class="folders" aria-labelledby="folders-heading" tabindex="-1">
      <h2 id="folders-heading">Folders</h2>
      <form method="POST" action="?/create" class="folder-form" use:enhance>
        <label class="visually-hidden" for="folder-name">New folder name</label>
        <input id="folder-name" name="name" placeholder="New folder name" required maxlength="160" />
        <button class="button quiet"><Icon name="plus" size={15} /> Create folder</button>
      </form>
      {#if data.folders.length}
        <ul class="folder-list">
          {#each data.folders as folder (folder.id)}
            {@const count = folderSizes.get(folder.id) ?? 0}
            <li>
              <div class="folder-identity">
                <a href={`/feeds?folder=${folder.id}`}>{folder.name}</a>
                <small>{count} {count === 1 ? "feed" : "feeds"}</small>
              </div>
              <details class="folder-edit">
                <summary class="button quiet" aria-label={`Edit folder ${folder.name}`}>Edit</summary>
                <div class="folder-edit-panel">
                  <form method="POST" action="?/rename" class="folder-form" use:enhance>
                    <input type="hidden" name="folder" value={folder.id} />
                    <label class="visually-hidden" for={`name-${folder.id}`}>Folder name</label>
                    <input id={`name-${folder.id}`} name="name" value={folder.name} required maxlength="160" />
                    <button class="button quiet">Rename</button>
                  </form>
                  <form method="POST" action="?/remove" use:enhance>
                    <input type="hidden" name="folder" value={folder.id} />
                    <button class="button quiet destructive">Remove folder</button>
                    <small>Its feeds will move to Unfiled.</small>
                  </form>
                </div>
              </details>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="empty-note">No folders yet.</p>
      {/if}
    </section>
  </div>
</main>

<style>
.manage-feeds {
  container-type: inline-size;
}
.page-title {
  margin-block: 16px 24px;
}
.manage-feeds > .status {
  margin-block: 0 14px;
}
.manage-layout {
  display: grid;
  align-items: start;
  gap: 24px;
}
.manage-layout section {
  min-inline-size: 0;
}
.section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.manage-layout h2 {
  margin: 0;
  font-size: 1.2rem;
}
.feed-search,
.folder-form > input:not([type="hidden"]) {
  min-width: 0;
  min-height: 38px;
  border: 1px solid var(--control-border);
  border-radius: 8px;
  background: var(--surface);
  color: var(--ink);
}
.feed-search {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-block: 12px 8px;
  padding-inline: 10px;
  color: var(--muted);
}
.feed-search:focus-within {
  outline: 2px solid var(--green);
  outline-offset: 2px;
}
.feed-search input {
  min-width: 0;
  width: 100%;
  padding-block: 7px;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--ink);
  font: inherit;
}
.move-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 12px;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
}
.selection-status,
.move-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  min-inline-size: 0;
}
.move-actions :global(.choice-picker) {
  min-inline-size: 0;
}
.move-actions .button[aria-disabled="true"]:not(:disabled) {
  cursor: default;
  opacity: .6;
}
.selection-status,
.search-count,
.feed-check-schedule,
.empty-note,
small {
  color: var(--muted);
  font-size: 13px;
}
.selection-status {
  padding-inline-start: 2px;
}
.clear-selection {
  min-height: 28px;
  padding-block: 3px;
}
.search-count {
  margin-block: 10px 0;
}
.feed-list,
.folder-list {
  list-style: none;
  margin: 10px 0 0;
  padding: 0;
}
.feed-list > li,
.folder-list > li {
  display: grid;
  align-items: center;
  gap: 8px;
  padding: 8px 4px;
  border-bottom: 1px solid var(--line);
  overflow-wrap: anywhere;
}
.feed-list > li {
  grid-template-columns: auto minmax(0, 1fr) auto;
}
.feed-list > li[hidden] {
  display: none;
}
.feed-list > li.selected {
  background: color-mix(in srgb, var(--accent) 57%, transparent);
}
.feed-select {
  display: grid;
  width: 36px;
  min-height: 40px;
  place-items: center;
  cursor: pointer;
}
.feed-select input {
  width: 17px;
  height: 17px;
  margin: 0;
  accent-color: var(--green);
  cursor: inherit;
}
.feed-title,
.folder-identity a {
  font-weight: 650;
  text-decoration-thickness: 1px;
  text-underline-offset: .18em;
}
.feed-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 3px 8px;
  margin-block-start: 5px;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.35;
}
.feed-meta > span + span:not(.feed-failure)::before {
  margin-inline-end: 8px;
  content: "·";
}
.has-unread {
  color: var(--ink);
  font-weight: 650;
}
.feed-failure {
  padding-inline: 6px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--error) 12%, var(--surface));
  color: var(--error);
}
summary {
  list-style: none;
  cursor: pointer;
}
summary::-webkit-details-marker {
  display: none;
}
.feed-details {
  position: relative;
}
.feed-details[open] > summary {
  background: var(--accent);
}
.detail-panel {
  position: absolute;
  z-index: 2;
  inset-block-start: calc(100% + 5px);
  inset-inline-end: 0;
  width: min(350px, calc(100vw - 56px));
  padding: 12px;
  border: 1px solid var(--control-border);
  border-radius: 10px;
  background: var(--surface);
  box-shadow: 0 8px 24px var(--shadow);
}
.detail-panel p,
.detail-panel dl {
  margin-block: 8px 12px;
  font-size: 13px;
}
.detail-panel dl {
  display: grid;
  gap: 3px;
}
.detail-panel dt {
  margin-block-start: 4px;
  color: var(--muted);
}
.detail-panel dd {
  margin: 0;
}
.detail-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: start;
  gap: 8px;
}
.remove-feed[open] {
  flex: 1 0 100%;
  padding-block-start: 8px;
  border-top: 1px solid var(--line);
}
.remove-feed[open] > summary {
  display: none;
}
.destructive {
  color: var(--error);
}
.feed-check-schedule {
  display: flex;
  gap: 6px;
  align-items: flex-start;
  margin-block: 12px 0;
}
.feed-check-schedule :global(svg) {
  margin-block-start: 2px;
  flex: 0 0 auto;
}
.folders {
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 10px;
  scroll-margin-top: 16px;
}
.folder-form {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-block-start: 12px;
}
.folder-form > input:not([type="hidden"]) {
  flex: 1 1 115px;
  padding: 6px 9px;
}
.folder-list > li {
  grid-template-columns: minmax(0, 1fr) auto;
  padding-inline: 0;
}
.folder-list > li:last-child {
  border-bottom: 0;
}
.folder-identity small,
.folder-edit-panel small {
  display: block;
  margin-block-start: 4px;
}
.folder-edit[open] {
  grid-column: 1 / -1;
}
.folder-edit[open] > summary {
  background: var(--accent);
}
.folder-edit-panel {
  display: grid;
  gap: 10px;
}
.folder-edit-panel .folder-form {
  margin-block-start: 8px;
}
.empty-note {
  margin-block: 12px 0;
}
@container (min-width: 680px) {
  .manage-layout {
    grid-template-columns: minmax(0, 1fr) minmax(238px, 32%);
  }
  .folder-jump {
    display: none;
  }
}
@media (max-width: 700px) {
  .manage-feeds .button,
  .move-bar :global(.choice-trigger),
  .folder-form > input:not([type="hidden"]),
  .feed-search,
  .feed-select {
    min-height: 44px;
  }
  .feed-details .icon-only,
  .feed-select {
    width: 44px;
  }
  .feed-search input,
  .folder-form > input:not([type="hidden"]) {
    font-size: 16px;
  }
}
</style>
