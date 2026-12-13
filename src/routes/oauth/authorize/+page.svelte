<script lang="ts">
import type { PageProps } from "./$types";
let { data }: PageProps = $props();
</script>

<svelte:head>
  <title>Connect an assistant · Bookmarkable</title>
</svelte:head>
<main class="reader">
  <header class="reader-heading">
    <h1>Connect {data.origin}?</h1>
  </header>
  {#if data.client.startsWith("dcr:")}
    <p>Bookmarkable hasn’t verified this assistant. Check the domain carefully.</p>
  {:else}
    <p>Client ID <strong>{data.client}</strong></p>
  {/if}
  <p>Signed in as {data.name}. Only continue if you started this request and trust the app at <strong>{data.uri}</strong>.</p>
  {#if data.requested.includes("read")}
    <p>This app can read your library, saved article text, notes and highlights.</p>
  {/if}
  {#if data.requested.includes("feeds-read")}
    <p>This app can read your feed entries and their stored text.</p>
  {/if}
  <p>Your AI provider may receive this content.</p>
  <p>Access lasts up to 24 hours. You can revoke it in Account or by signing out of this session.</p>
  <form method="POST" class="save-form">
    <input type="hidden" name="consent" value={data.proof}>
    {#if data.requested.some(scope => scope !== "read" && scope !== "feeds-read")}
      <p>Selected permissions let this app make changes without another prompt. Leave them unchecked for read-only access.</p>
    {/if}
    {#if data.requested.includes("save")}
      <label><input type="checkbox" name="save"> Also allow saving new links to Read later</label>
    {/if}
    {#if data.requested.includes("organize")}
      <label><input type="checkbox" name="organize"> Also allow adding and removing tags on selected bookmarks</label>
    {/if}
    {#if data.requested.includes("feed-save")}
      <label><input type="checkbox" name="feed-save"> Also allow saving feed entries to Read later</label>
    {/if}
    {#if data.requested.includes("feed-status")}
      <label><input type="checkbox" name="feed-status"> Also allow marking feed entries read or unread. Read entries expire after 30 days.</label>
    {/if}
    {#if data.requested.includes("private-cleanup")}
      <label><input type="checkbox" name="private-cleanup"> Also allow moving suspected private links to Trash one at a time. Public links can match. Trash expires after 24 hours.</label>
    {/if}
    {#if data.requested.includes("cleanup")}
      <label><input type="checkbox" name="cleanup"> Also allow moving links with recorded 404 or 410 errors to Trash and restoring any recoverable bookmark. Trash expires after 24 hours.</label>
    {/if}
    <div class="row-action">
      <button class="button quiet" name="decision" value="deny">Cancel</button>
      <button class="button" name="decision" value="allow">Allow access</button>
    </div>
  </form>
</main>
<style>
h1,
strong {
  overflow-wrap: anywhere;
}
</style>
