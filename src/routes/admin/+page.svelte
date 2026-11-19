<script lang="ts">
import { enhance } from "$app/forms";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let copied = $state("");
const countFormat = new Intl.NumberFormat();
const sizeFormat = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 1,
});

function formatStorage(bytes: number) {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${sizeFormat.format(bytes / 1000)} kB`;
  if (bytes < 1_000_000_000) {
    return `${sizeFormat.format(bytes / 1_000_000)} MB`;
  }
  return `${sizeFormat.format(bytes / 1_000_000_000)} GB`;
}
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
    <p><a href="/">Library</a> · <a href="/account">Account</a></p>
    <h1>Invitations</h1>
  </header>
  {#if data.ready}
    <form class="save-form" method="POST" action="?/invite" use:enhance>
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
            {#if !invite.used_at && !invite.revoked_at && invite.expires_at > data.now}
              <form method="POST" action="?/revoke" use:enhance>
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
    <p>Storage estimates cover saved content, including archived bookmarks and recoverable Trash.</p>
    <ul class="account-list">
      {#each data.accounts as account (account.id)}
        <li>
          <div>
            <strong>{account.name}</strong>{account.role === "admin" ? " · Admin" : ""}{account.disabled_at ? " · Disabled" : ""}
            <br>
            <span>{countFormat.format(account.bookmarks)} {account.bookmarks === 1 ? "bookmark" : "bookmarks"} · {formatStorage(account.bytes)}</span>
          </div>
          {#if account.role === "member"}
            <form method="POST" action="?/access" use:enhance>
              <input type="hidden" name="id" value={account.id}>
              <button class="button quiet" name="access" value={account.disabled_at ? "enable" : "disable"}>
                {account.disabled_at ? "Enable account" : "Disable account"}
              </button>
            </form>
          {/if}
        </li>
      {/each}
    </ul>
  </section>
</main>
