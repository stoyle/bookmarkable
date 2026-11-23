<script lang="ts">
import { goto } from "$app/navigation";
import { onMount } from "svelte";
import { captureFragment } from "#lib/capture-link.ts";
import type { captureInput } from "#lib/bookmark-input.ts";
import type { z } from "zod";

type Capture = z.output<typeof captureInput>;
let input = $state<Capture>();
let status = $state("Preparing link…");
let link = $state("");
let shared = $state(false);
let sameTab = $state(false);
let saving = $state(false);
let failed = $state(false);
let originalFragment = "";

let timeout: number | undefined;

function leaveCapture() {
  window.clearTimeout(timeout);
  if (sameTab) history.back();
  else window.close();
}

async function prepare() {
  originalFragment = location.hash;
  const capture = captureFragment(location.hash);
  shared = capture.shared;
  sameTab = capture.sameTab;
  if (location.hash) {
    await goto(location.pathname, { shallow: true, replace: true });
  }
  if (!capture.input.success) {
    status = capture.input.error.issues[0].message;
    failed = true;
    return;
  }
  input = capture.input.data;
  if (shared) status = "Save to Read later?";
  else await save();
}

async function save() {
  if (!input || saving || link) return;
  saving = true;
  failed = false;
  status = "Saving…";
  try {
    const response = await fetch("/capture", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(input),
    });
    const result = await response.json();
    if (response.status === 401) {
      location.replace("/login?next=%2Fcapture" + originalFragment);
      return;
    }
    if (!response.ok) {
      throw new Error(result.error || "Could not save this page.");
    }
    status = result.message;
    link = `/read/${result.id}`;
    if (!shared && result.created) {
      timeout = window.setTimeout(leaveCapture, 2200);
    }
  } catch (error) {
    status = error instanceof Error
      ? error.message
      : "Could not save this page.";
    failed = true;
  } finally {
    saving = false;
  }
}

onMount(() => {
  void prepare();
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
    {#if shared && input && !link}
      <p class="capture-url">{input.url}</p>
    {/if}
    <div class="capture-links">
      {#if shared && input && !link}
        <button type="button" class="button primary" disabled={saving} onclick={save}>Save link</button>
      {/if}
      {#if link}<a href={link} onclick={() => window.clearTimeout(timeout)}>View bookmark</a>{/if}
      {#if !shared && (link || failed)}
        <button type="button" class="button quiet" onclick={leaveCapture}>{sameTab ? "Back to page" : "Close"}</button>
      {/if}
      {#if (shared && input) || failed}<a href="/?view=library">{shared && input && !link && !failed ? "Cancel" : "Open library"}</a>{/if}
    </div>
    <noscript>Enable JavaScript to save this link, or paste it into the library.</noscript>
  </div>
</main>
