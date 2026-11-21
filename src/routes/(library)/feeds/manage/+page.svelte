<script lang="ts">
import { enhance } from "$app/forms";
import Icon from "#lib/Icon.svelte";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let names = $derived(new Map(data.folders.map(({ id, name }) => [id, name])));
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
    <h2>Move feeds</h2>
    {#if data.subscriptions.length}
      <form method="POST" action="?/move" use:enhance>
        <div class="utility-nav folder-form">
          <label for="destination">Destination</label>
          <select id="destination" name="folder">
            <option value="unfiled">Unfiled</option>
            {#each data.folders as folder (folder.id)}
              <option value={folder.id}>{folder.name}</option>
            {/each}
          </select>
          <button class="button primary">Move selected</button>
        </div>
        <fieldset class="feed-list">
          <legend class="visually-hidden">Feeds to move</legend>
          {#each data.subscriptions as feed (feed.id)}
            <label>
              <input type="checkbox" name="feed" value={feed.id}>
              <span>{feed.title || new URL(feed.url).hostname}</span>
              <small>{(feed.folder_id && names.get(feed.folder_id)) || "Unfiled"}</small>
            </label>
          {/each}
        </fieldset>
      </form>
    {:else}
      <p>No feeds to move yet.</p>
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
.folder-form input,
.folder-form select {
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
.folder-list {
  list-style: none;
}
.folder-list li,
.feed-list label {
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
.folder-list summary {
  list-style: none;
}
.folder-list summary::-webkit-details-marker {
  display: none;
}
.feed-list label {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) minmax(0, 35%);
  gap: 8px;
  align-items: center;
}
small {
  color: var(--muted);
}
</style>
