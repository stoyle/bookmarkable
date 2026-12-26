<script lang="ts">
import EmptyState from "#lib/EmptyState.svelte";
import PageHeader from "#lib/PageHeader.svelte";
import ActionFeedback from "#lib/ActionFeedback.svelte";
import { fromAction } from "svelte/attachments";
import ConfirmationActions from "#lib/ConfirmationActions.svelte";
import { enhance } from "$app/forms";
import { invalidateAll } from "$app/navigation";
import AccountUsageSummary from "#lib/AccountUsageSummary.svelte";
import { tourPath } from "#lib/onboarding.ts";
import { usePasskey } from "#lib/passkey-client.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let notice = $state<{ message?: string; error?: string }>({});
let busy = $state(false);
const storage = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const sessionDate = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

async function addPasskey() {
  busy = true;
  notice = {};
  try {
    await usePasskey({ action: "add" });
    notice = { message: "Passkey added." };
    await invalidateAll();
  } catch (error) {
    notice = {
      error: error instanceof Error ? error.message : "Unable to add a passkey.",
    };
  } finally {
    busy = false;
  }
}
</script>

<svelte:head>
  <title>Account · Bookmarkable</title>
</svelte:head>

<main class="reader account-page">
  <PageHeader title="Account" />
  <p>Signed in as {data.account.name}.</p>
  <section class="account-section" id="private-copies">
    <h2>Private copies</h2>
    <form method="POST" action="?/automaticCopies" {@attach fromAction(enhance)}>
      <button
        type="submit"
        class="button quiet copy-setting"
        role="switch"
        aria-checked={data.automaticCopies}
        aria-describedby="copy-description copy-copyright"
        name="enabled"
        value={data.automaticCopies ? "off" : "on"}>
        Save private copies automatically
        <span class="badge-switch" aria-hidden="true"></span>
      </button>
    </form>
    <p id="copy-description">
      For faster reading, save articles when you bookmark or import them and when you open older
      bookmarks.
    </p>
    <p id="copy-copyright">
      <strong>Respect copyright.</strong> Only save articles for personal reading when you have
      permission or the law allows it. Bookmarkable respects publisher restrictions but can’t detect
      them all. <a href="/legal/terms">Terms of service</a>
    </p>
    <p>
      Turning this off keeps existing copies. Removed copies stay removed until you save them again.
    </p>
    {#if data.cleanup.copies}
      {#if data.account.recent}
        {#key data.cleanup.copy_stamp}
          <details>
            <summary class="button quiet destructive">Clear private copies</summary>
            <form
              class="save-form"
              method="POST"
              action="?/clearCopies"
              {@attach fromAction(enhance)}>
              <p>
                Remove saved feed text, article versions and their reading positions, and cancel
                pending copies for
                <strong
                  >{data.cleanup.copies}
                  {data.cleanup.copies === 1 ? "bookmark" : "bookmarks"}</strong
                >, including Trash. Your links, tags, notes and highlighted passages stay.
              </p>
              <input type="hidden" name="stamp" value={data.cleanup.copy_stamp}>
              <ConfirmationActions label="Clear all copies" name="confirm" value="yes" />
            </form>
          </details>
        {/key}
      {:else}
        <a href="/login?next=%2Faccount">Sign in again to clear private copies</a>
      {/if}
    {/if}
    <ActionFeedback result={{ error: form?.copyError, message: form?.copyMessage }} />
  </section>
  <section class="account-section">
    <h2>Library and feed usage</h2>
    <p><AccountUsageSummary usage={data.usage} /></p>
    <p>
      Bookmark storage includes recoverable Trash. Feed storage estimates cover subscriptions and
      their stored items.
    </p>
  </section>
  {#if data.account.role === "member"}
    <section class="account-section">
      <h2>Saved article storage</h2>
      <p>{storage.format(data.captureBytes / (1024 * 1024))} of 256 MiB used.</p>
      <p>
        Delete older versions from Article options or empty Trash to make room.
        <a href="/export" data-sveltekit-preload-data="tap">Export your library</a> to keep a copy
        first.
      </p>
    </section>
  {/if}
  <section class="account-section">
    <h2>Getting started</h2>
    <a class="button quiet" href={tourPath("welcome", true)}>Restart the tour</a>
  </section>
  <section class="account-section" id="assistants">
    <h2>Connected assistants</h2>
    <p>
      <a href="/connecting-ai#assistants">Manage permissions in Connecting AI</a> or revoke a
      connection here.
    </p>
    {#if data.assistants.length}
      <ul class="account-list">
        {#each data.assistants as assistant (assistant.id)}
          <li>
            <div>
              <strong
                >{assistant.client_id.startsWith("dcr:")
                  ? assistant.origin
                  : assistant.client_id}</strong
              >
              · {assistant.scope}<br>
              <small>Expires {sessionDate.format(assistant.expires_at)} UTC</small>
            </div>
            <details>
              <summary class="button quiet">Revoke access</summary>
              <form method="POST" action="?/disconnect">
                <p>This assistant will lose access to your library.</p>
                <ConfirmationActions
                  label="Revoke access"
                  name="connection"
                  value={assistant.id} />
              </form>
            </details>
          </li>
        {/each}
      </ul>
    {:else}
      <EmptyState compact icon="bot" title="No assistants connected." />
    {/if}
  </section>
  {#if data.account.development}
    {#if data.developmentRole}
      <section class="account-section">
        <h2>Local role preview</h2>
        <p>
          Previewing the {data.developmentRole === "admin" ? "Admin" : "Member"} view with your
          local library and feeds.
        </p>
        <form method="POST" action="?/developmentRole">
          <button
            type="submit"
            class="button quiet"
            name="role"
            value={data.developmentRole === "admin" ? "member" : "admin"}>
            {data.developmentRole === "admin" ? "Switch to Member" : "Switch to Admin"}
          </button>
        </form>
      </section>
    {:else}
      <p>This is a local development session.</p>
    {/if}
  {:else}
    <section class="account-section">
      <h2>Sessions</h2>
      <p>
        {data.sessions.length} active {data.sessions.length === 1 ? "session" : "sessions"}. Times
        are in UTC.
      </p>
      <ActionFeedback result={{ error: form?.sessionError, message: form?.sessionMessage }} />
      <ul class="account-list">
        {#each data.sessions as session (session.id)}
          <li>
            <div>
              <strong>{session.browser_label ?? "Unknown browser"}</strong>{session.current
                ? " · This session"
                : ""}
              <br>
              <small
                >Signed in {sessionDate.format(session.authenticated_at)}. Expires
                {sessionDate.format(session.expires_at)}.</small
              >
            </div>
            {#if !session.current}
              <form method="POST" action="?/revokeSession" {@attach fromAction(enhance)}>
                <button type="submit" class="button quiet" name="session" value={session.id}>
                  Sign out
                </button>
              </form>
            {/if}
          </li>
        {/each}
      </ul>
      {#if data.sessions.length > 1}
        <form method="POST" action="?/revokeSession" {@attach fromAction(enhance)}>
          <button type="submit" class="button quiet" name="session" value="other">
            Sign out all other sessions
          </button>
        </form>
      {/if}
    </section>
    <section class="account-section">
      <h2>Passkeys</h2>
      <p>
        {data.passkeys.length} {data.passkeys.length === 1 ? "passkey" : "passkeys"} registered.
        Times are in UTC.
      </p>
      <ActionFeedback result={{ error: form?.passkeyError }} />
      <ul class="account-list">
        {#each data.passkeys as key (key.management_id)}
          <li>
            <div>
              <strong>{key.browser_label ?? "Passkey"}</strong><br>
              <small
                >Added {sessionDate.format(key.created_at)}.{#if key.last_used_at}
                  Last used {sessionDate.format(key.last_used_at)}.
                {/if}</small
              >
            </div>
            {#if data.account.recent && data.passkeys.length > 1}
              <details>
                <summary class="button quiet">Remove passkey</summary>
                <form
                  class="save-form"
                  method="POST"
                  action="?/removePasskey"
                  {@attach fromAction(enhance)}>
                  <input type="hidden" name="key" value={key.management_id}>
                  <label class="confirm-passkey">
                    <input type="checkbox" name="confirm" value="yes" required>
                    Sign out everywhere and use a remaining passkey to sign in
                  </label>
                  <ConfirmationActions label="Remove passkey" />
                </form>
              </details>
            {/if}
          </li>
        {/each}
      </ul>
      {#if data.account.recent}
        <button class="button quiet" type="button" disabled={busy} onclick={addPasskey}>
          Add a passkey
        </button>
      {:else}
        <a href="/login?next=%2Faccount">Sign in again to manage passkeys</a>
      {/if}
      <ActionFeedback result={notice} />
    </section>
    <form action="/logout" method="POST">
      <button type="submit" class="button quiet">Sign out</button>
    </form>
  {/if}
  <section class="account-section account-delete" id="danger-zone">
    <h2>Danger zone</h2>
    <ActionFeedback result={{ message: form?.libraryMessage, error: form?.libraryError }} />
    {#if data.cleanup.count}
      <p>
        Permanently delete all
        <strong
          >{data.cleanup.count} saved {data.cleanup.count === 1 ? "article" : "articles"}</strong
        >, including Trash. Your account, feeds and settings stay.
      </p>
      <p>
        <a href="/export" data-sveltekit-preload-data="tap">Export your library</a> first if you
        want a backup.
      </p>
      {#if data.account.recent}
        {#key data.cleanup.stamp}
          <details open={Boolean(form?.libraryError)}>
            <summary class="button quiet destructive">Delete all saved articles</summary>
            <form
              class="save-form"
              method="POST"
              action="?/deleteArticles"
              {@attach fromAction(enhance)}>
              <p>
                This deletes your bookmarks, private copies, tags, notes, passages, shared links and
                reading progress. You can’t undo this.
              </p>
              <input type="hidden" name="stamp" value={data.cleanup.stamp}>
              <label for="confirm-library">Type DELETE ARTICLES to confirm</label>
              <input
                id="confirm-library"
                name="confirmation"
                required
                autocomplete="off"
                spellcheck="false">
              <ConfirmationActions label="Permanently delete articles" />
            </form>
          </details>
        {/key}
      {:else}
        <a href="/login?next=%2Faccount">Sign in again to delete all saved articles</a>
      {/if}
    {:else if !form?.libraryMessage}
      <p>You have no saved articles.</p>
    {/if}
    {#if !data.account.development && data.account.role === "member"}
      <p>Delete your account and saved library and sign out on every device.</p>
      <ActionFeedback result={{ error: form?.error }} />
      {#if data.account.recent}
        <details open={Boolean(form?.error)}>
          <summary class="button quiet destructive">Delete account</summary>
          <form class="save-form" method="POST" action="?/delete">
            <label for="confirm-delete">Type DELETE to confirm</label>
            <input id="confirm-delete" name="confirmation" required autocomplete="off">
            <ConfirmationActions label="Permanently delete account" />
          </form>
        </details>
      {:else}
        <a href="/login?next=%2Faccount">Sign in again to delete your account</a>
      {/if}
    {/if}
  </section>
  <section class="account-section">
    <h2>Policies</h2>
    <ul>
      <li><a href="/legal/terms">Terms of service</a></li>
      <li><a href="/legal/privacy">Privacy notice</a></li>
      <li><a href="/legal/cookies">Cookies and browser storage</a></li>
      <li><a href="/contact">Contact</a></li>
    </ul>
  </section>
</main>

<style>
.copy-setting {
  min-height: 44px;
  text-align: start;
  white-space: normal;
  gap: 16px;
}
.account-delete .save-form {
  margin-block-start: 8px;
  grid-template-columns: minmax(0, 1fr);
}
.account-delete {
  padding: 16px;
  margin-block-end: 20px;
  border: 1px solid color-mix(in srgb, var(--error) 50%, var(--line));
  border-radius: 10px;
}
.account-delete h2 {
  color: var(--error);
  margin-block-start: 0;
}
.account-delete :global(.button) {
  white-space: normal;
}
.account-list li {
  flex-wrap: wrap;
}
.account-list details[open] {
  flex-basis: 100%;
}

.confirm-passkey {
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
