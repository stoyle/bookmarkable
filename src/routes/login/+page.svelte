<script lang="ts">
import { onMount } from "svelte";
import { onboardingReturnKey } from "#lib/onboarding.ts";
import { usePasskey } from "#lib/passkey-client.ts";

let invite = $state("");
let name = $state("");
let busy = $state(false);
let notice = $state("");
let destination = "/";
let capture = "";

onMount(() => {
  const next = new URLSearchParams(location.search).get("next");
  if (next?.startsWith("/") && !next.startsWith("//") && !next.includes("\\")) {
    const url = new URL(next, location.origin);
    if (url.origin === location.origin && !url.pathname.startsWith("//")) {
      destination = url.pathname + url.search;
    }
  }
  if (location.hash.startsWith("#invite=")) invite = location.hash.slice(8);
  else if (destination === "/capture") capture = location.hash;
  if (location.hash) {
    history.replaceState(
      history.state,
      "",
      location.pathname + location.search,
    );
  }
});

async function submit(event: SubmitEvent) {
  event.preventDefault();
  if (busy) return;
  busy = true;
  notice = "";
  try {
    const { onboardingPending } = await usePasskey(
      invite ? { action: "invite", name, token: invite } : { action: "login" },
    );
    const target = destination + capture;
    try {
      if (onboardingPending) {
        sessionStorage.setItem(onboardingReturnKey, target);
      } else sessionStorage.removeItem(onboardingReturnKey);
    } catch {
      // The tour can still open when browser storage is unavailable.
    }
    location.replace(onboardingPending ? "/onboarding" : target);
  } catch (error) {
    notice = error instanceof DOMException && error.name === "NotAllowedError"
      ? "Passkey setup or sign-in was canceled. Try again when you’re ready."
      : error instanceof Error
      ? error.message
      : "Could not sign in.";
  } finally {
    busy = false;
  }
}
</script>

<svelte:head>
  <title>Sign in · Bookmarkable</title>
</svelte:head>

<main class="capture-shell">
  <div class="capture-card">
    <p class="wordmark">Bookmarkable</p>
    <h1>{invite ? "Accept your invite" : "Sign in"}</h1>
    <form class="save-form" onsubmit={submit}>
      {#if invite}
        <label for="display-name">Display name</label>
        <input id="display-name" bind:value={name} required maxlength="80" autocomplete="nickname">
      {/if}
      <button class="button primary" disabled={busy}>
        {busy ? "Waiting for passkey…" : invite ? "Create a passkey" : "Sign in with a passkey"}
      </button>
    </form>
    {#if !invite}<p>New to Bookmarkable? Ask for an invitation.</p>{/if}
    <p role="status">{notice}</p>
    <p><a href="/legal" target="_blank" rel="noreferrer">Terms, privacy and cookies (opens in a new tab)</a></p>
    <p><a href="/contact">Contact</a></p>
  </div>
</main>
