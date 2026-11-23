<script lang="ts">
import { enhance } from "$app/forms";
import ChoicePicker from "#lib/ChoicePicker.svelte";
import { dismissiblePopup } from "#lib/popup-dismissal.ts";
import Icon from "#lib/Icon.svelte";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let names = $derived(new Map(data.folders.map(({ id, name }) => [id, name])));
let destinations = $derived([
  { value: "unfiled", label: "Unfiled" },
  ...data.folders.map(({ id, name }) => ({ value: id, label: name })),
]);
const checkDate = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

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
  <header class="library-title"><h1>Manage feeds</h1></header>

  {#if form?.error}<p class="status failure" role="alert">{form.error}</p>
  {:else if form?.message}<p class="status" role="status">{form.message}</p>{/if}

  <section>
    <h2>Folders</h2>
    <form method="POST" action="?/create" class="utility-nav folder-form" use:enhance>
      <label class="visually-hidden" for="folder-name">New folder name</label>
      <input id="folder-name" name="name" placeholder="New folder name" required maxlength="160">
      <button class="button primary">Create folder</button>
    </form>
    {#if data.folders.length}
      <ul class="folder-list">
        {#each data.folders as folder (folder.id)}
          <li>
            <a href={`/feeds?folder=${folder.id}`}>{folder.name}</a>
            <details>
              <summary class="button quiet" aria-label={`Edit folder ${folder.name}`}>Edit</summary>
              <form method="POST" action="?/rename" class="utility-nav folder-form" use:enhance>
                <input type="hidden" name="folder" value={folder.id}>
                <label class="visually-hidden" for={`name-${folder.id}`}>Folder name</label>
                <input id={`name-${folder.id}`} name="name" value={folder.name} required maxlength="160">
                <button class="button quiet">Rename</button>
              </form>
              <form method="POST" action="?/remove" class="utility-nav folder-form" use:enhance>
                <input type="hidden" name="folder" value={folder.id}>
                <button class="button quiet">Remove folder</button>
                <small>Feeds in this folder will move to Unfiled.</small>
              </form>
            </details>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <section>
    <h2>Subscriptions</h2>
    {#if data.subscriptions.length}
      <p class="feed-check-schedule">Automatic checks run about every 15 minutes while a signed-in Bookmarkable tab is visible.</p>
      <form id="move-feeds" method="POST" action="?/move" class="utility-nav folder-form" use:enhance>
        <ChoicePicker name="folder" label="Destination folder" options={destinations} value="unfiled"
          searchPlaceholder={destinations.length > 8 ? "Find a folder" : undefined} />
        <button class="button primary">Move selected</button>
      </form>
      <ul class="feed-list">
        {#each data.subscriptions as feed (feed.id)}
          {@const title = feed.title || new URL(feed.url).hostname}
          {@const lastCheck = feed.last_attempted_at ?? feed.refreshed_at}
          <li>
            <input type="checkbox" form="move-feeds" name="feed" value={feed.id}
              aria-label={`Select ${title} to move`}>
            <div class="feed-description">
              <div class="feed-name">
                <a href={`/feeds?feed=${feed.id}`}><strong>{title}</strong></a>
                {#if feed.refresh_error}<span class="feed-failure">Refresh failed</span>{/if}
              </div>
              {#if feed.description}<small>{feed.description}</small>{/if}
              {#if feed.website_url}
                <a class="feed-website" href={feed.website_url} target="_blank" rel="noreferrer">
                  <Icon name="external" size={13} /> Open website
                </a>
              {/if}
              <small>{feed.url}</small>
              <small>{(feed.folder_id && names.get(feed.folder_id)) || "Unfiled"} · {feed.items} {feed.items === 1 ? "item" : "items"} · {feed.unread} unread</small>
              {#if lastCheck}
                <small>Last checked <time datetime={lastCheck.toISOString()}>{checkDate.format(lastCheck)} UTC</time></small>
              {:else}
                <small>Waiting for the first check</small>
              {/if}
              {#if feed.refresh_error}
                <small>{feed.refresh_error}</small>
                {#if feed.refreshed_at}
                  <small>Last successful check <time datetime={feed.refreshed_at.toISOString()}>{checkDate.format(feed.refreshed_at)} UTC</time></small>
                {/if}
              {/if}
            </div>
            <details class="remove-feed" use:dismissiblePopup ontoggle={focusUnsubscribeConfirmation}>
              <summary class="button quiet" aria-label={`Unsubscribe from ${title}`}>Unsubscribe</summary>
              <form method="POST" action="?/unsubscribe" use:enhance>
                <input type="hidden" name="feed" value={feed.id}>
                <p>Unsubscribing removes this feed and its items from Feeds. Saved bookmarks stay in your library.</p>
                <div class="utility-nav">
                  <button class="button quiet" type="button" onclick={cancelUnsubscribe}>Cancel</button>
                  <button class="button quiet">Confirm unsubscribe</button>
                </div>
              </form>
            </details>
          </li>
        {/each}
      </ul>
    {:else}
      <p>No feeds followed yet.</p>
    {/if}
  </section>
</main>

<style>
.manage-feeds section {
  margin-block: 24px;
}
.folder-form {
  margin-block: 8px;
}
.folder-form > input {
  max-width: 100%;
  min-width: 0;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
  color: var(--ink);
}
.folder-list,
.feed-list {
  margin: 12px 0;
  padding: 0;
  border: 0;
}
.folder-list,
.feed-list {
  list-style: none;
}
.folder-list li,
.feed-list li {
  border-bottom: 1px solid var(--line);
  padding: 8px 0;
  overflow-wrap: anywhere;
}
.folder-list li > a {
  display: inline-block;
  margin-right: 12px;
}
.folder-list details {
  display: inline;
}
.folder-list summary,
.remove-feed summary {
  list-style: none;
}
.folder-list summary::-webkit-details-marker,
.remove-feed summary::-webkit-details-marker {
  display: none;
}
.feed-list li {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 8px;
  align-items: start;
}
.feed-name {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
}
.feed-failure {
  padding: 2px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--error) 12%, var(--surface));
  color: var(--error);
  font-size: 12px;
  font-weight: 650;
}
.feed-description small {
  display: block;
}
.feed-website {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
}
.feed-check-schedule {
  color: var(--muted);
  font-size: 13px;
}
.remove-feed[open] {
  grid-column: 2 / -1;
}
.remove-feed[open] > summary {
  display: none;
}
.remove-feed p {
  margin-block: 6px;
  font-size: 13px;
}
.remove-feed summary {
  cursor: pointer;
}
@media (max-width: 700px) {
  .manage-feeds .button,
  .folder-form :global(.choice-trigger),
  .folder-form > input {
    min-height: 44px;
  }
  .folder-form > input {
    font-size: 16px;
  }
}
small {
  color: var(--muted);
}
</style>
