<script lang="ts">
import { invalidateAll } from "$app/navigation";
import { tourPath } from "#lib/onboarding.ts";
import { usePasskey } from "#lib/passkey-client.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let notice = $state("");
let busy = $state(false);
const storage = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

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
    <h1>Account</h1>
  </header>
  <p>Signed in as {data.account.name}.</p>
  {#if data.account.role === "member"}
    <section class="account-section">
      <h2>Saved article storage</h2>
      <p>{storage.format(data.captureBytes / (1024 * 1024))} of 256 MiB used.</p>
      <p>Delete older versions from Article options or empty Trash to make room. <a href="/export" data-sveltekit-preload-data="tap">Export your library</a> to keep a copy first.</p>
    </section>
  {/if}
  <section class="account-section">
    <h2>Getting started</h2>
    <a class="button quiet" href={tourPath("welcome", true)}>Restart the tour</a>
  </section>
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
    {#if data.account.role === "member"}
      <section class="account-section">
        <h2>Delete account</h2>
        <p>Delete your account and saved library and sign out on every device. <a href="/export" data-sveltekit-preload-data="tap">Export your library</a> first if you want a copy.</p>
        {#if form?.error}<p role="alert">{form.error}</p>{/if}
        {#if data.account.recent}
          <form class="save-form" method="POST" action="?/delete">
            <label for="confirm-delete">Type DELETE to confirm</label>
            <input id="confirm-delete" name="confirmation" required autocomplete="off">
            <button class="button quiet">Permanently delete account</button>
          </form>
        {:else}
          <a href="/login?next=%2Faccount">Sign in again to delete your account</a>
        {/if}
      </section>
    {/if}
    <form action="/logout" method="POST"><button class="button quiet">Sign out</button></form>
  {/if}
  <section class="account-section">
    <h2>Policies</h2>
    <ul>
      <li><a href="/legal/terms">Terms of service</a></li>
      <li><a href="/legal/privacy">Privacy notice</a></li>
      <li><a href="/legal/cookies">Cookies and browser storage</a></li>
    </ul>
  </section>
</main>
