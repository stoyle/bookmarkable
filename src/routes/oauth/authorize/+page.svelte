<script lang="ts">
import type { PageProps } from "./$types";
let { data }: PageProps = $props();
</script>

<svelte:head>
  <title>Connect an assistant · Bookmarkable</title>
</svelte:head>
<main class="reader">
  <header class="reader-heading">
    <h1>Connect {data.client}?</h1>
  </header>
  <p>Signed in as {data.name}. Only continue if you started this request and trust the app at <strong>{data.uri}</strong>.</p>
  <p>This app can read your library, saved article text, notes, highlights, and feed entries. Your AI provider may receive that content.</p>
  <p>Access lasts up to 24 hours. You can revoke it in Account or by signing out of this session.</p>
  <form method="POST" class="save-form">
    {#if data.requested.includes("save")}
      <label><input type="checkbox" name="save"> Also allow saving new links to Read later</label>
    {/if}
    {#if data.requested.includes("feed-status")}
      <label><input type="checkbox" name="feed-status"> Also allow marking feed entries read or unread. Read entries expire after 30 days.</label>
    {/if}
    {#if data.requested.includes("cleanup")}
      <label><input type="checkbox" name="cleanup"> Also allow moving links with recorded 404 or 410 errors to Trash and restoring any recoverable bookmark. Trash expires after 24 hours. The app can act without another prompt.</label>
    {/if}
    <div class="row-action">
      <button class="button quiet" name="decision" value="deny">Cancel</button>
      <button class="button" name="decision" value="allow">Allow access</button>
    </div>
  </form>
</main>
<style>
strong {
  overflow-wrap: anywhere;
}
</style>
