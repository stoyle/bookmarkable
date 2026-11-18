<script lang="ts">
import { enhance } from "$app/forms";
import { invalidate } from "$app/navigation";
import { onMount } from "svelte";
import Icon from "#lib/Icon.svelte";
import type { PageProps } from "./$types";

let { data }: PageProps = $props();
let queue = $derived(data.queue);
let completed = $derived(queue.ready + queue.unavailable);
let total = $derived(completed + queue.pending + queue.fetching);
let updating = $state(false);

onMount(() => {
  // Keep the status current when a proxy or browser buffers the event stream.
  const refresh = window.setInterval(() => {
    if (!document.hidden && !updating) void invalidate("app:capture-queue");
  }, 4000);
  return () => window.clearInterval(refresh);
});
</script>

<svelte:head>
  <title>Capture queue · Bookmarkable</title>
</svelte:head>

<main class="capture-shell queue-shell">
  <div class="capture-card queue-card">
    <a class="capture-back" href="/"><Icon name="arrow-left" size={16} /> Library</a>
    <header class="queue-heading">
      <h1>Capture queue</h1>
      <form method="POST" action={queue.paused ? "?/resume" : "?/pause"}
        use:enhance={({ cancel }) => {
          if (updating) {
            cancel();
            return;
          }
          updating = true;
          return async ({ result, update }) => {
            try {
              if (result.type === "success") await invalidate("app:capture-queue");
              else await update();
            } finally {
              updating = false;
            }
          };
        }}>
        <button class="button quiet queue-toggle" aria-disabled={updating || undefined}>
          {queue.paused ? "Resume queue" : "Pause queue"}
        </button>
      </form>
    </header>

    <p class="queue-state" role="status">
      {#if queue.paused}
        <strong>Paused</strong>
        {#if queue.fetching} · Active fetches will finish.{:else} · New attempts are on hold.{/if}
      {:else if queue.fetching}
        <strong>Capturing {queue.fetching === 1 ? "an article" : `${queue.fetching} articles`}…</strong>
      {:else if queue.pending}
        <strong>Waiting for the next attempt…</strong>
      {:else if total}
        <strong>Queue complete</strong>
      {:else}
        <strong>No imports in the queue</strong>
      {/if}
    </p>

    {#if total}
      <label class="queue-progress">
        <span>{completed.toLocaleString()} of {total.toLocaleString()} finished</span>
        <progress value={completed} max={total}></progress>
      </label>
    {/if}
    <dl class="queue-counts">
      <div><dt>Queued</dt><dd>{queue.pending.toLocaleString()}</dd></div>
      <div><dt>Fetching</dt><dd>{queue.fetching.toLocaleString()}</dd></div>
      <div><dt>Readable copies</dt><dd>{queue.ready.toLocaleString()}</dd></div>
      <div><dt>Link only</dt><dd>{queue.unavailable.toLocaleString()}</dd></div>
    </dl>

    <p class="queue-help">Capture continues while the Bookmarkable server is running. Each imported link gets one automatic attempt. Links without a readable copy can still be opened or refreshed from the library.</p>
  </div>
</main>
