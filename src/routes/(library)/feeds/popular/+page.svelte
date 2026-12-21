<script lang="ts">
import { fromAction } from "svelte/attachments";
import { enhance } from "$app/forms";
import { getFeedRefresh } from "#lib/feed-refresh-context.ts";
import Icon from "#lib/Icon.svelte";
import ListActionFeedback from "#lib/ListActionFeedback.svelte";
import { listAction } from "#lib/list-action.ts";
import { popularFeedTopics } from "#lib/popular-feeds.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
const follow = listAction("url");
const feedRefresh = getFeedRefresh();

$effect(() => {
  if (form && "added" in form && form.added) feedRefresh.requestCheck();
});
</script>

<svelte:head>
  <title>Popular feeds · Bookmarkable</title>
</svelte:head>

<main class="library popular-feeds">
  <a class="button quiet" href="/feeds"><Icon name="arrow-left" size={16} /> Back to Feeds</a>
  <header class="library-title"><h1>Popular feeds</h1></header>
  <p class="catalog-description">Curated suggestions by topic.</p>

  <nav class="utility-nav feed-topics" aria-label="Feed topics">
    {#each popularFeedTopics as topic (topic.id)}
      {const selected = $derived(topic.id === data.topic.id)}
      <a class={["button", { primary: selected, quiet: !selected }]}
        href={topic.id === "news" ? "/feeds/popular" : `?topic=${topic.id}`}
        aria-current={selected ? "page" : undefined}>{topic.label}</a>
    {/each}
  </nav>
  {#if data.limitReached}
    <p class="status">You’re following the maximum of {data.limit} feeds.</p>
  {/if}
  <ListActionFeedback result={form} />

  <ul class="catalog" aria-label={`${data.topic.label} feeds`}>
    {#each data.topic.feeds as feed (feed.url)}
      <li>
        <div>
          <h2>{feed.name}</h2>
          <p>{feed.description}</p>
        </div>
        {#if data.followed.has(feed.url)}
          <span class="following">
            <Icon name="check" size={16} /> Following
          </span>
        {:else}
          <form method="POST" action={`?/follow&topic=${data.topic.id}`} {@attach fromAction(enhance, () => follow.submit)}>
            <button class="button quiet" name="url" value={feed.url}
              disabled={data.limitReached || follow.pending.has(feed.url)}
              aria-label={`Follow ${feed.name}`}>
              {follow.pending.has(feed.url) ? "Checking…" : "Follow"}
            </button>
          </form>
        {/if}
      </li>
    {/each}
  </ul>
</main>

<style>
.library-title {
  margin-block-start: 16px;
}
.catalog-description {
  margin-block: 6px 18px;
  color: var(--muted);
}
.feed-topics {
  row-gap: 6px;
}
.catalog {
  max-width: 700px;
  list-style: none;
  margin: 16px 0 0;
  padding: 0;
  border-top: 1px solid var(--line);
}
.catalog li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding-block: 14px;
  border-bottom: 1px solid var(--line);
}
.catalog h2 {
  margin: 0;
  font-size: 1rem;
  overflow-wrap: anywhere;
}
.catalog p {
  margin: 4px 0 0;
  color: var(--muted);
  font-size: 14px;
}
.catalog .button,
.following {
  min-inline-size: 92px;
}
.following {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  color: var(--muted);
  font-size: 14px;
}
@media (max-width: 700px) {
  .button {
    min-height: 44px;
  }
}
</style>
