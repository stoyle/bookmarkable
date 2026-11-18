<script lang="ts">
import { invalidateAll } from "$app/navigation";
import { usePasskey } from "#lib/passkey-client.ts";
import type { PageProps } from "./$types";

let { data }: PageProps = $props();
let notice = $state("");
let busy = $state(false);

async function addPasskey() {
  busy = true;
  notice = "";
  try {
    await usePasskey({ action: "add" });
    notice = "Passkey added.";
    await invalidateAll();
  } catch (error) {
    notice = error instanceof Error
      ? error.message
      : "Unable to add a passkey.";
  } finally {
    busy = false;
  }
}
</script>

<svelte:head>
  <title>Account · Bookmarkable</title>
</svelte:head>

<main class="reader account-page">
  <header class="reader-heading">
    <p><a href="/">Library</a>{#if data.account.role === "admin"} · <a href="/admin">Invitations</a>{/if}</p>
    <h1>Account</h1>
  </header>
  <p>Signed in as {data.account.name}.</p>
  {#if data.account.development}
    <p>This is a local development session.</p>
  {:else}
    <section class="account-section">
      <h2>Passkeys</h2>
      <p>{data.passkeys} {data.passkeys === 1 ? "passkey" : "passkeys"} registered. Add a backup on another device or a security key.</p>
      {#if data.account.recent}
        <button class="button quiet" type="button" disabled={busy} onclick={addPasskey}>Add a passkey</button>
      {:else}
        <a href="/login?next=%2Faccount">Sign in again to add a passkey</a>
      {/if}
      <p role="status">{notice}</p>
    </section>
    <form action="/logout" method="POST"><button class="button quiet">Sign out</button></form>
  {/if}
</main>
