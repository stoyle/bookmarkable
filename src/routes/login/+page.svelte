<script lang="ts">
import { onMount } from "svelte";
import { onboardingReturnKey } from "#lib/onboarding.ts";
import { checkInvitation, usePasskey } from "#lib/passkey-client.ts";

let invite = $state<string | null>(null);
let inviteStatus = $state<"checking" | "ready" | "unavailable" | "failed">("checking");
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
    history.replaceState(history.state, "", location.pathname + location.search);
  }
  if (invite !== null) void loadInvitation(invite);
});

async function loadInvitation(token: string) {
  inviteStatus = "checking";
  try {
    inviteStatus = (await checkInvitation(token)) ? "ready" : "unavailable";
  } catch {
    inviteStatus = "failed";
  }
}

async function submit(event: SubmitEvent) {
  event.preventDefault();
  if (busy || (invite !== null && inviteStatus !== "ready")) return;
  busy = true;
  notice = "";
  try {
    const { onboardingPending } = await usePasskey(
      invite === null ? { action: "login" } : { action: "invite", name, token: invite },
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
    notice =
      error instanceof DOMException && error.name === "NotAllowedError"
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
    {#if invite !== null && inviteStatus !== "ready"}
      <h1>Invitation</h1>
      {#if inviteStatus === "checking"}
        <p role="status">Checking invitation…</p>
      {:else if inviteStatus === "unavailable"}
        <p role="status">This invitation is unavailable. Invitations can only be used once.</p>
        <p><a href="/login" data-sveltekit-reload>Sign in with an existing passkey</a></p>
      {:else}
        <p role="status">Could not check the invitation.</p>
        <button class="button quiet" type="button" onclick={() => loadInvitation(invite ?? "")}>
          Try again
        </button>
      {/if}
    {:else}
      <h1>{invite === null ? "Sign in" : "Accept your invite"}</h1>
      <form class="save-form" onsubmit={submit}>
        {#if invite !== null}
          <label for="display-name">Display name</label>
          <input
            id="display-name"
            bind:value={name}
            required
            maxlength="80"
            autocomplete="nickname">
        {/if}
        <button type="submit" class="button primary" disabled={busy}>
          {busy
            ? "Waiting for passkey…"
            : invite === null
              ? "Sign in with a passkey"
              : "Create a passkey"}
        </button>
      </form>
      {#if invite === null}
        <p>New to Bookmarkable? Ask for an invitation.</p>
      {/if}
    {/if}
    <p role="status">{notice}</p>
    <p>
      <a href="/legal" target="_blank" rel="noreferrer"
        >Terms, privacy and cookies (opens in a new tab)</a
      >
    </p>
    <p><a href="/contact">Contact</a></p>
  </div>
</main>
