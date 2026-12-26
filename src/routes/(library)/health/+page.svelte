<script lang="ts">
import ActionFeedback from "#lib/ActionFeedback.svelte";
import EmptyState from "#lib/EmptyState.svelte";
import PageHeader from "#lib/PageHeader.svelte";
import Pagination from "#lib/Pagination.svelte";
import { fromAction } from "svelte/attachments";
import ConfirmationActions from "#lib/ConfirmationActions.svelte";
import { enhance } from "$app/forms";
import { bookmarkTitle } from "#lib/bookmark-title.ts";
import PublisherCaptureNotice from "#lib/PublisherCaptureNotice.svelte";
import { allowsLiveArticle, publisherCaptureNotice } from "#lib/publisher-capture-notice.ts";
import { healthViews, issueExplanation, issueLabel } from "#lib/library-health.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let submitting = $state(false);
const submit: NonNullable<Parameters<typeof enhance>[1]> = () => {
  submitting = true;
  return async ({ update }) => {
    try {
      await update();
    } finally {
      submitting = false;
    }
  };
};

function actionUrl(action: "retry" | "trash" | "retryTimeouts" | "trashGone") {
  return `?/${action}&view=${data.view}&page=${data.page}`;
}

const date = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeZone: "UTC",
});
const descriptions = {
  gone: "The publisher returned HTTP 404 or 410 on the last failed capture. Any previously saved copy is still in your library.",
  blocked: "The publisher required access, rejected the request, or limited it.",
  timeout: "The request timed out in Bookmarkable or at the publisher.",
  other: "These links could not be downloaded or converted to a readable article.",
  duplicates:
    "These bookmarks share an address after common tracking parameters are removed. Review them before deciding what to keep.",
};
</script>

<svelte:head>
  <title>Library health · Bookmarkable</title>
</svelte:head>

<main class="utility-page">
  <PageHeader title="Library health" />
  <nav class="utility-nav" aria-label="Library health categories">
    {#each healthViews as item (item.id)}
      <a
        class="button {data.view === item.id ? "primary" : "quiet"}"
        aria-current={data.view === item.id ? "page" : undefined}
        href={`/health?view=${item.id}`}
        >{item.label} <span>{data.counts[item.id]}</span></a
      >
    {/each}
  </nav>
  <p>{descriptions[data.view]}</p>
  {#if data.view === "gone" && data.counts.gone}
    <details class="bulk-trash">
      <summary class="button quiet">Move all to Trash</summary>
      <form
        method="POST"
        action={actionUrl("trashGone")}
        {@attach fromAction(enhance, () => submit)}>
        <p>
          This moves all {data.counts.gone} gone bookmarks, including any saved copies, to Trash.
          You can restore them within 24 hours.
        </p>
        <ConfirmationActions label="Move all to Trash" disabled={submitting} />
      </form>
    </details>
  {:else if data.view === "timeout" && data.counts.timeout}
    <form
      class="health-actions"
      method="POST"
      action={actionUrl("retryTimeouts")}
      {@attach fromAction(enhance, () => submit)}>
      <button type="submit" class="button quiet" disabled={submitting}>
        Retry all timed-out captures
      </button>
    </form>
  {/if}
  <ActionFeedback result={form} />
  {#if data.view === "duplicates"}
    {#each data.duplicates as group (group.url)}
      <section class="utility-row">
        <h2>{group.url}</h2>
        <ul>
          {#each group.entries as item (item.id)}
            <li>
              {@render entry(item)}
              {#if item.unavailable}
                {@render issue(item)}
              {/if}
              {@render actions(item)}
            </li>
          {/each}
        </ul>
      </section>
    {:else}
      <EmptyState compact icon="check" title="No likely duplicates found." />
    {/each}
  {:else}
    {#each data.issues as item (item.id)}
      <div class="utility-row">
        {@render entry(item)}
        {@render issue(item)}
        {@render actions(item)}
      </div>
    {:else}
      <EmptyState compact icon="check" title="No bookmarks in this category." />
    {/each}
  {/if}
  <Pagination
    page={data.page}
    pages={data.pages}
    hrefFor={(page) => `?view=${data.view}&page=${page}`} />
</main>

{#snippet entry(item: { id: string; title: string; url: string })}
  <a href={`/read/${item.id}`}>{bookmarkTitle(item.title, item.url)}</a>
  <a class="utility-url" href={item.url} target="_blank" rel="noreferrer">{item.url}</a>
{/snippet}

{#snippet issue(item: (typeof data.issues)[number])}
  {const restriction = $derived(publisherCaptureNotice(item.error_code))}
  {#if restriction}
    <PublisherCaptureNotice notice={restriction} />
    {#if item.unavailable && !item.has_copy && allowsLiveArticle(item.error_code)}
      <p><a href={`/read/${item.id}`}>Read live</a></p>
    {/if}
    {#if item.checked_at || item.has_copy}
      <p class="bookmark-meta">
        {item.checked_at ? `Checked ${date.format(item.checked_at)}` : ""}{item.checked_at &&
        item.has_copy
          ? " · "
          : ""}{item.has_copy ? "Saved copy available" : ""}
      </p>
    {/if}
  {:else}
    <p>
      <strong>{issueLabel(item.error_code)}</strong>{item.checked_at
        ? ` · Checked ${date.format(item.checked_at)}`
        : ""}{item.has_copy ? " · Saved copy available" : ""}
    </p>
    <p>{issueExplanation(item.error_code)}</p>
  {/if}
  {#if item.blocked_host}
    <p>Publisher domain <strong>{item.blocked_host}</strong></p>
  {/if}
{/snippet}

{#snippet actions(item: { id: string; title: string; url: string; busy: boolean })}
  {const title = $derived(bookmarkTitle(item.title, item.url))}
  <form class="health-actions" method="POST" {@attach fromAction(enhance, () => submit)}>
    <input type="hidden" name="id" value={item.id}>
    {#if item.busy}
      <small>Capture in progress</small>
    {:else}
      <button
        type="submit"
        class="button quiet"
        formaction={actionUrl("retry")}
        disabled={submitting}
        aria-label={`Retry capture for ${title}`}>
        Retry capture
      </button>
    {/if}
    <button
      type="submit"
      class="button quiet"
      formaction={actionUrl("trash")}
      disabled={submitting}
      aria-label={`Move ${title} to Trash`}>
      Move to Trash
    </button>
  </form>
{/snippet}

<style>
.bulk-trash,
.health-actions {
  margin-block: 0.55rem;
}
.bulk-trash form {
  margin-block-end: 1rem;
}
.health-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem;
}
.health-actions .button {
  min-height: 32px;
}
</style>
