<script lang="ts">
import { fromAction } from "svelte/attachments";
import ConfirmationActions from "#lib/ConfirmationActions.svelte";
import { enhance } from "$app/forms";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();

const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

function pageUrl(page: number) {
  return page > 1 ? `/admin/inbox?page=${page}` : "/admin/inbox";
}
</script>

<svelte:head>
  <title>Contact inbox · Bookmarkable</title>
</svelte:head>

<main class="reader account-page">
  <header class="reader-heading">
    <p><a href="/admin">Admin</a></p>
    <h1>Contact inbox</h1>
  </header>
  {#if form?.error}
    <p role="alert">{form.error}</p>
  {/if}
  {#if form?.notice}
    <p role="status">{form.notice}</p>
  {/if}

  {#if data.messages.length}
    <ul class="messages">
      {#each data.messages as contact (contact.id)}
        <li>
          <article>
            <header>
              <h2>{contact.name}</h2>
              <p>
                {#if !contact.read_at}
                  <strong>Unread</strong> ·
                {/if}<time datetime={contact.created_at.toISOString()}
                  >{dateFormat.format(contact.created_at)} UTC</time
                >
              </p>
            </header>
            <p class="sender">
              <a href={"mailto:" + encodeURIComponent(contact.email).replace("%40", "@")}
                >{contact.email}</a
              >
              {#if contact.phone}
                <span>{contact.phone}</span>
              {/if}
            </p>
            <p class="body">{contact.message}</p>
            <div class="message-actions">
              <form method="POST" {@attach fromAction(enhance)}>
                <input type="hidden" name="id" value={contact.id}>
                <button
                  type="submit"
                  class="button quiet"
                  name="operation"
                  value={contact.read_at ? "unread" : "read"}>
                  {contact.read_at ? "Mark unread" : "Mark read"}
                </button>
              </form>
              <details>
                <summary class="button quiet">Delete…</summary>
                <form method="POST" {@attach fromAction(enhance)}>
                  <input type="hidden" name="id" value={contact.id}>
                  <ConfirmationActions label="Delete message" name="operation" value="delete" />
                </form>
              </details>
            </div>
          </article>
        </li>
      {/each}
    </ul>
  {:else}
    <p>{data.page === 1 ? "No contact messages yet." : "No messages on this page."}</p>
  {/if}

  {#if data.page > 1 || data.hasNext}
    <nav class="message-actions" aria-label="Inbox pages">
      {#if data.page > 1}
        <a class="button quiet" href={pageUrl(data.page - 1)}>Previous</a>
      {/if}
      {#if data.hasNext}
        <a class="button quiet" href={pageUrl(data.page + 1)}>Next</a>
      {/if}
    </nav>
  {/if}
</main>

<style>
.messages {
  list-style: none;
  padding: 0;
  display: grid;
  gap: 12px;
}
article {
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  padding: 16px;
  overflow-wrap: anywhere;
}
h2 {
  margin: 0;
  font-size: 1.25rem;
}
header p,
.sender {
  margin: 4px 0 0;
  color: var(--muted);
}
.sender {
  display: flex;
  flex-wrap: wrap;
  column-gap: 12px;
}
.body {
  white-space: pre-wrap;
}
.message-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}
details form {
  margin-top: 8px;
}
</style>
