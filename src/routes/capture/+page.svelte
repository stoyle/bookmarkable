<script lang="ts">
import { goto } from "$app/navigation";
import { onMount } from "svelte";
import { captureInput } from "#lib/bookmark-input.ts";

let status = $state("Saving…");
let link = $state("");
let failed = $state(false);

let timeout: number | undefined;

onMount(() => {
  async function save() {
    const params = new URLSearchParams(location.hash.slice(1));
    if (location.hash) {
      await goto(location.pathname, { shallow: true, replace: true });
    }
    const input = captureInput.safeParse({
      url: params.get("url"),
      title: params.get("title") || undefined,
      quote: params.get("quote") || undefined,
    });

    if (!input.success) {
      status = input.error.issues[0].message;
      failed = true;
      return;
    }

    try {
      const response = await fetch("/capture", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(input.data),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Could not save this page.");
      }
      status = result.message;
      link = `/read/${result.id}`;
      if (result.created) {
        timeout = window.setTimeout(() => window.close(), 2200);
      }
    } catch (error) {
      status = error instanceof Error
        ? error.message
        : "Could not save this page.";
      failed = true;
    }
  }

  void save();
  return () => window.clearTimeout(timeout);
});
</script>

<svelte:head>
  <title>Save · Bookmarkable</title>
</svelte:head>

<main class="capture-shell">
  <div class="capture-card">
    <p class="wordmark">Bookmarkable</p>
    <h1 aria-live="polite">{status}</h1>
    <div class="capture-links">
      {#if link}<a href={link} onclick={() => window.clearTimeout(timeout)}>View bookmark</a>{/if}
      {#if link || failed}
        <button class="button quiet" onclick={() => window.close()}>Close</button>
      {/if}
      {#if failed}<a href="/">Open library</a>{/if}
    </div>
    <noscript>Enable JavaScript for the bookmarklet, or paste a URL into the library.</noscript>
  </div>
</main>
