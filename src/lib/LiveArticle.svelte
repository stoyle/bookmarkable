<script lang="ts">
import type { Snippet } from "svelte";
import PublisherCaptureNotice from "./PublisherCaptureNotice.svelte";
import {
  canRetryLiveArticle,
  publisherCaptureNotice,
  type PublisherNotice,
} from "./publisher-capture-notice.ts";

let {
  endpoint,
  originalUrl,
  heading,
  restriction,
  fallback,
}: {
  endpoint: string;
  originalUrl: string;
  heading: string;
  restriction: PublisherNotice;
  fallback?: Snippet;
} = $props();

let article = $state<{
  html?: string;
  title?: string;
  byline?: string | null;
  error?: string;
  publisherRestriction?: string;
}>();
let retry = $state(0);
const failed = "The live article couldn’t be loaded.";

$effect(() => {
  const url = endpoint;
  retry;
  const controller = new AbortController();
  article = undefined;
  void (async () => {
    try {
      const response = await fetch(url, {
        method: "POST",
        signal: controller.signal,
      });
      const result = await response.json();
      if (!controller.signal.aborted) article = result;
    } catch {
      if (!controller.signal.aborted) article = { error: failed };
    }
  })();
  return () => controller.abort();
});
</script>

{#if article?.html}
  <PublisherCaptureNotice
    notice={{
      title: "Reading live from the publisher",
      detail:
        "This text-only view is loaded for this visit. Highlights, passage notes, and offline downloads are unavailable.",
      technical: restriction.technical,
    }}
    {originalUrl} />
  <article class="article-body live-article">
    {#if article.title && article.title !== heading}
      <h2>{article.title}</h2>
    {/if}
    {#if article.byline}
      <p class="bookmark-meta">{article.byline}</p>
    {/if}
    {@html article.html}
  </article>
{:else if article}
  <PublisherCaptureNotice
    notice={publisherCaptureNotice(article.publisherRestriction) ?? {
      title: "Live article unavailable",
      detail: article.error ?? failed,
      technical: restriction.technical,
    }}
    {originalUrl} />
  {@render fallback?.()}
  {#if canRetryLiveArticle(article.publisherRestriction)}
    <button type="button" class="button quiet live-retry" onclick={() => retry++}>
      Retry live article
    </button>
  {/if}
{:else}
  <p class="reader-status" role="status">Loading the live article…</p>
  <noscript
    ><p>
      <a href={originalUrl} target="_blank" rel="noreferrer">Open the original</a> to read this
      article.
    </p></noscript
  >
{/if}

<style>
.live-article,
.live-retry {
  margin-block-start: 1rem;
}
</style>
