<script lang="ts">
import { enhance } from "$app/forms";
import Icon from "#lib/Icon.svelte";
import { libraryUrl } from "#lib/library-url.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let confirming = $state<string>();
let removing = $state(false);
</script>

<svelte:head>
  <title>Tags · Bookmarkable</title>
</svelte:head>

<main class="utility-page">
  <a class="capture-back" href="/"><Icon name="arrow-left" size={16} /> Library</a>
  <h1>Tags</h1>
  <p class="status" role="status">{form?.message ?? ""}</p>
  {#if form?.error}<p class="status failure" role="alert">{form.error}</p>{/if}

  <ul class="tag-management" aria-label="Library tags">
    {#each data.tags as item (item.tag)}
      <li class="utility-row">
        <div class="tag-management-row">
          <a href={libraryUrl({ tags: [item.tag] })}>{item.tag}</a>
          <small>{item.count} {item.count === 1 ? "bookmark" : "bookmarks"}</small>
          {#if confirming !== item.tag}
            <button type="button" class="button quiet" aria-label={`Remove tag ${item.tag}`}
              disabled={removing} onclick={() => confirming = item.tag}>Remove</button>
          {/if}
        </div>
        {#if confirming === item.tag}
          <form method="POST" action="?/remove" class="tag-removal"
            use:enhance={() => {
              removing = true;
              return async ({result, update}) => {
                try {
                  await update();
                  if (result.type === "success") confirming = undefined;
                } finally {
                  removing = false;
                }
              };
            }}>
            <input type="hidden" name="tag" value={item.tag}>
            <p>Remove this tag from all bookmarks? The bookmarks will stay in your library.</p>
            <div class="utility-nav">
              <button type="submit" class="button primary" disabled={removing}>Remove tag</button>
              <button type="button" class="button quiet" disabled={removing} onclick={() => confirming = undefined}>Cancel</button>
            </div>
          </form>
        {/if}
      </li>
    {:else}
      <li>No tags yet.</li>
    {/each}
  </ul>
</main>
