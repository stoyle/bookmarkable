<script lang="ts">
import type { PageProps } from "./$types";
let { data, form }: PageProps = $props();
let both = $derived(data.requested.includes("read") && data.requested.includes("feeds-read"));
let library = $state(true);
let feeds = $state(true);

$effect(() => {
  if (form?.callback) window.location.replace(form.callback);
});
</script>

<svelte:head>
  <title>Connect an assistant · Bookmarkable</title>
</svelte:head>
<main class="reader">
  {#if form?.callback}
    <header class="reader-heading">
      <h1>Returning to your app</h1>
    </header>
    <p>
      If your browser doesn’t take you back automatically,
      <a href={form.callback} rel="noreferrer" data-sveltekit-reload>continue to your app</a>.
    </p>
  {:else}
    <header class="reader-heading">
      <h1>{data.local ? "Connect a local application?" : `Connect ${data.origin}?`}</h1>
    </header>
    <p>Signed in as <strong>{data.name}</strong>.</p>
    {#if data.local}
      <p>
        If you allow access, your browser will send a one-time code to an app on this device.
        Bookmarkable can’t verify which app will receive it.
      </p>
      <p>Only continue if you started this connection in an app you trust on this device.</p>
      <p>Callback address <code dir="ltr">{data.uri}</code></p>
    {:else}
      {#if data.client.startsWith("dcr:")}
        <p>Bookmarkable hasn’t verified this assistant. Check the domain carefully.</p>
      {/if}
      <p>
        Only continue if you started this request and trust the app at
        <strong dir="ltr">{data.uri}</strong>.
      </p>
    {/if}
    {#if !data.client.startsWith("dcr:")}
      <p>Client ID <strong>{data.client}</strong></p>
    {/if}
    <p>
      Your AI provider may receive this content. Access lasts up to 24 hours. Manage permissions in
      Connecting AI or revoke access in Account.
    </p>
    <form method="POST" class="save-form">
      <input type="hidden" name="consent" value={data.proof}>
      {#if both}
        <p>Choose what this app can read.</p>
        <label
          ><input type="checkbox" name="read" bind:checked={library}> Library, collections, saved
          article text, notes and highlights</label
        >
        <label
          ><input type="checkbox" name="feeds-read" bind:checked={feeds}> Feed entries and their
          stored text</label
        >
        {#if !library && !feeds}
          <p role="status">Select at least one read permission or cancel.</p>
        {/if}
      {:else if data.requested.includes("read")}
        <p>
          This app can read your library, collections, saved article text, notes and highlights.
        </p>
      {:else}
        <p>This app can read your feed entries and their stored text.</p>
      {/if}
      {#if data.requested.some((scope) => scope !== "read" && scope !== "feeds-read")}
        <p>
          Leave the changes below unchecked for read-only access. For any changes you allow,
          Bookmarkable won’t ask again during this connection.
        </p>
      {/if}
      {#if library && data.requested.includes("save")}
        <label><input type="checkbox" name="save"> Also allow saving new links to Read later</label>
      {/if}
      {#if library && data.requested.includes("organize")}
        <label
          ><input type="checkbox" name="organize"> Also allow adding and removing tags on selected
          bookmarks</label
        >
      {/if}
      {#if library && data.requested.includes("collections")}
        <label
          ><input type="checkbox" name="collections"> Also allow creating, editing and reordering
          collections, removing empty collections and moving bookmarks</label
        >
      {/if}
      {#if feeds && data.requested.includes("feed-save")}
        <label
          ><input type="checkbox" name="feed-save"> Also allow saving feed entries to Read
          later</label
        >
      {/if}
      {#if feeds && data.requested.includes("feed-status")}
        <label
          ><input type="checkbox" name="feed-status"> Also allow marking feed entries read or
          unread. Read entries expire after 30 days.</label
        >
      {/if}
      {#if library && data.requested.includes("private-cleanup")}
        <label
          ><input type="checkbox" name="private-cleanup"> Also allow moving suspected private links
          to Trash one at a time. Public links can match. Trash expires after 24 hours.</label
        >
      {/if}
      {#if library && data.requested.includes("cleanup")}
        <label
          ><input type="checkbox" name="cleanup"> Also allow moving links with recorded 404 or 410
          errors to Trash and restoring any recoverable bookmark. Trash expires after 24
          hours.</label
        >
      {/if}
      <div class="row-action">
        <button type="submit" class="button quiet" name="decision" value="deny">Cancel</button>
        <button
          type="submit"
          class="button"
          name="decision"
          value="allow"
          disabled={both && !library && !feeds}>
          Allow access
        </button>
      </div>
    </form>
  {/if}
</main>
<style>
h1,
code,
strong {
  overflow-wrap: anywhere;
}
</style>
