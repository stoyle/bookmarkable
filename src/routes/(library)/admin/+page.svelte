<script lang="ts">
import { fromAction } from "svelte/attachments";
import ConfirmationActions from "#lib/ConfirmationActions.svelte";
import { enhance } from "$app/forms";
import AccountUsageSummary from "#lib/AccountUsageSummary.svelte";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let copied = $state("");
const deletionDateFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeZone: "UTC",
});
const earliestDeletion = $derived(
  new Date(data.now.getTime() + 86_400_000).toISOString().slice(0, 10),
);

async function copyInvitation(link: string) {
  try {
    await navigator.clipboard.writeText(link);
    copied = "Copied.";
  } catch {
    copied = "Select the link to copy it.";
  }
}
</script>

<svelte:head>
  <title>Invitations · Bookmarkable</title>
</svelte:head>

<main class="reader account-page">
  <header class="reader-heading">
    <h1>Invitations</h1>
    <a href="/admin/connecting-ai" class="button quiet">AI server setup</a>
    <a href="/admin/inbox" class="button quiet">Contact inbox{data.unreadContacts ? ` (${data.unreadContacts} unread)` : ""}</a>
  </header>
  {#if !data.recent}
    <p><a href="/login?next=%2Fadmin">Sign in again to manage invitations, accounts, and sessions</a>.</p>
  {:else if data.ready}
    <form class="save-form" method="POST" action="?/invite" {@attach fromAction(enhance)}>
      <label for="invite-label">Invite label</label>
      <input id="invite-label" name="label" required maxlength="80" placeholder="Who is this for?">
      <button class="button primary">Create invite link</button>
    </form>
  {:else}
    <p><a href="/account">Add a backup passkey</a> before inviting anyone.</p>
  {/if}
  {#if form?.link}
    <section class="account-section save-form">
      <label for="invite-link">Share this link once. It expires in seven days.</label>
      <input id="invite-link" readonly value={form.link}>
      <button type="button" class="button quiet" onclick={() => copyInvitation(form?.link ?? "")}>Copy link</button>
      <p role="status">{copied}</p>
    </section>
  {/if}
  {#if form?.error}<p role="alert">{form.error}</p>{/if}
  {#if form?.message}<p role="status">{form.message}</p>{/if}
  <section class="account-section">
    <h2>Invite links</h2>
    {#if data.invitations.length}
      <ul class="account-list">
        {#each data.invitations as invite (invite.token_hash)}
          <li>
            <span>{invite.label} · {invite.used_at ? "Used" : invite.revoked_at ? "Revoked" : invite.expires_at <= data.now ? "Expired" : "Pending"}</span>
            {#if data.recent && !invite.used_at && !invite.revoked_at && invite.expires_at > data.now}
              <form method="POST" action="?/revoke" {@attach fromAction(enhance)}>
                <button class="button quiet" name="key" value={invite.token_hash}>Revoke</button>
              </form>
            {/if}
          </li>
        {/each}
      </ul>
    {:else}<p>No invitations yet.</p>{/if}
  </section>
  <section class="account-section">
    <h2>Accounts and storage</h2>
    <p>Bookmark storage includes recoverable Trash. Feed storage estimates cover subscriptions and their stored items.</p>
    {#if data.recent && data.canRevokeSessions}
      <details>
        <summary class="button quiet">Sign out everyone</summary>
        <form class="save-form" method="POST" action="?/revokeSessions" {@attach fromAction(enhance)}>
          <input type="hidden" name="account" value="all">
          <label class="confirm-sign-out">
            <input type="checkbox" name="confirm" value="yes" required>
            End every active session, including mine
          </label>
          <ConfirmationActions label="Sign out everyone" />
        </form>
      </details>
    {/if}
    <ul class="account-list">
      {#each data.accounts as account (account.id)}
        <li>
          <div>
            <strong>{account.name}</strong>{account.role === "admin" ? " · Admin" : ""}{account.disabled_at ? " · Suspended" : ""}
            <br>
            <AccountUsageSummary usage={account} />
            {#if account.deletion_scheduled_at}
              <br>
              <span>Deletion scheduled for {deletionDateFormat.format(account.deletion_scheduled_at)} (UTC)</span>
            {/if}
          </div>
          {#if data.recent && (data.canRevokeSessions || account.role === "member")}
            <div class="member-actions">
              {#if data.canRevokeSessions}
                <form method="POST" action="?/revokeSessions" {@attach fromAction(enhance)}>
                  <button class="button quiet" name="account" value={account.id}>
                    {account.role === "admin" ? `Sign out all sessions for ${account.name}` : "Sign out all sessions"}
                  </button>
                </form>
              {/if}
              {#if account.role === "member"}
                <form method="POST" action="?/access" {@attach fromAction(enhance)}>
                  <input type="hidden" name="id" value={account.id}>
                  <button class="button quiet" name="access" value={account.disabled_at ? "enable" : "disable"}>
                    {account.disabled_at ? "Restore access" : "Suspend account"}
                  </button>
                  {#if account.deletion_scheduled_at}<small>Restoring access cancels deletion.</small>{/if}
                </form>
                {#if account.deletion_scheduled_at}
                  <form method="POST" action="?/deletionSchedule" {@attach fromAction(enhance)}>
                    <input type="hidden" name="id" value={account.id}>
                    <button class="button quiet" name="operation" value="cancel">Cancel deletion</button>
                  </form>
                {:else if account.disabled_at}
                  <details>
                    <summary class="button quiet">Schedule deletion</summary>
                    <form class="save-form" method="POST" action="?/deletionSchedule" {@attach fromAction(enhance)}>
                      <input type="hidden" name="id" value={account.id}>
                      <label for={`deletion-${account.id}`}>Deletion date (UTC)</label>
                      <input id={`deletion-${account.id}`} type="date" name="date" min={earliestDeletion} required>
                      <small>The account and its library are permanently deleted when due.</small>
                      <ConfirmationActions label="Schedule permanent deletion" name="operation" value="schedule" />
                    </form>
                  </details>
                {/if}
              {/if}
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  </section>
</main>

<style>
.confirm-sign-out {
  display: flex;
  align-items: center;
  gap: 8px;
}
.confirm-sign-out input {
  width: auto;
}
.member-actions {
  display: grid;
  justify-items: start;
  gap: 8px;
}
.member-actions small {
  display: block;
}
.member-actions summary {
  cursor: pointer;
}
.member-actions details form {
  margin-block-start: 8px;
}
@media (max-width: 550px) {
  .account-list li:has(.member-actions) {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
