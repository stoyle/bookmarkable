<script lang="ts">
import Icon from "#lib/Icon.svelte";
import { bookmarkTitle } from "#lib/bookmark-title.ts";
import { healthViews, issueLabel } from "#lib/library-health.ts";
import type { PageProps } from "./$types";

let { data }: PageProps = $props();
const date = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeZone: "UTC",
});
const descriptions = {
  gone:
    "The publisher returned HTTP 404 or 410 on the last failed capture. Any previously saved copy is still in your library.",
  blocked:
    "The publisher required access, rejected the request, or limited it.",
  timeout: "The publisher took too long to respond during capture.",
  other:
    "These links could not be downloaded or converted to a readable article.",
  duplicates:
    "These bookmarks share an address after common tracking parameters are removed. Review them before deciding what to keep.",
};
</script>

<svelte:head>
  <title>Library health · Bookmarkable</title>
</svelte:head>

<main class="utility-page">
  <a class="capture-back" href="/"><Icon name="arrow-left" size={16} /> Library</a>
  <h1>Library health</h1>
  <nav class="utility-nav" aria-label="Library health categories">
    {#each healthViews as item (item.id)}
      <a class="button {data.view === item.id ? 'primary' : 'quiet'}"
        aria-current={data.view === item.id ? "page" : undefined}
        href={`/health?view=${item.id}`}>{item.label} <span>{data.counts[item.id]}</span></a>
    {/each}
  </nav>
  <p>{descriptions[data.view]}</p>
  {#if data.view === "duplicates"}
    {#each data.duplicates as group (group.url)}
      <section class="utility-row">
        <h2>{group.url}</h2>
        <ul>
          {#each group.entries as item (item.id)}
            <li>{@render entry(item)}</li>
          {/each}
        </ul>
      </section>
    {:else}
      <p>No likely duplicates found.</p>
    {/each}
  {:else}
    {#each data.issues as item (item.id)}
      <div class="utility-row">
        {@render entry(item)}
        <p>{issueLabel(item.error_code)}{item.checked_at ? ` · Checked ${date.format(item.checked_at)}` : ""}</p>
      </div>
    {:else}
      <p>No bookmarks in this category.</p>
    {/each}
  {/if}
  {#if data.pages > 1}
    <nav class="utility-nav" aria-label="Pagination">
      {#if data.page > 1}<a class="button quiet" href={`?view=${data.view}&page=${data.page - 1}`}>Previous</a>{/if}
      <span>Page {data.page} of {data.pages}</span>
      {#if data.page < data.pages}<a class="button quiet" href={`?view=${data.view}&page=${data.page + 1}`}>Next</a>{/if}
    </nav>
  {/if}
</main>

{#snippet entry(item: { id: string; title: string; url: string; archived: boolean })}
  <a href={`/read/${item.id}`}>{bookmarkTitle(item.title, item.url)}</a>
  {#if item.archived}<small>Archived</small>{/if}
  <a class="utility-url" href={item.url} target="_blank"
  rel="noreferrer">{item.url}</a>
{/snippet}
