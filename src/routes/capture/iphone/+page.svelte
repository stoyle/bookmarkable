<script lang="ts">
import Icon from "#lib/Icon.svelte";
import type { PageProps } from "./$types";

let { data }: PageProps = $props();
let copyStatus = $state("");

async function copyPrefix() {
  try {
    await navigator.clipboard.writeText(data.prefix);
    copyStatus = "Copied.";
  } catch {
    copyStatus = "Select and copy the address below.";
  }
}
</script>

<svelte:head>
  <title>Save from iPhone · Bookmarkable</title>
</svelte:head>

<main class="capture-shell">
  <div class="capture-card share-setup">
    <a class="capture-back" href="/"><Icon name="arrow-left" size={16} /> Library</a>
    <h1>Save from iPhone</h1>
    {#if data.loopback}
      <p class="share-setup-note">This address is local to this device. Open these instructions from a Bookmarkable address your iPhone can reach before setting up the shortcut.</p>
    {:else}
      <p>Use the iPhone share sheet to send a link to this Bookmarkable instance. Set up the shortcut once on your iPhone.</p>
    {/if}
    <ol>
      <li>In <strong>Shortcuts</strong>, create a shortcut named <strong>Save to Bookmarkable</strong>. In its details, enable <strong>Show in Share Sheet</strong> and choose <strong>URLs</strong> as the input type.</li>
      <li>Add <strong>Get Item from List</strong> and use the first item from <strong>Shortcut Input</strong>.</li>
      <li>Add <strong>URL Encode</strong> and use the item from the previous action.</li>
      <li>Add a <strong>Text</strong> action. Paste the address below and insert the <strong>URL Encoded Text</strong> variable immediately after it, on the same line.</li>
      <li>Add <strong>Open URLs</strong> and pass it the output of the <strong>Text</strong> action.</li>
    </ol>
    <label class="share-prefix">
      Capture address for the Text action
      <input value={data.prefix} readonly onclick={(event) => event.currentTarget.select()} />
    </label>
    <button type="button" class="button quiet" onclick={copyPrefix}>Copy address</button>
    <span class="share-copy-status" role="status">{copyStatus}</span>
    <p>In Safari or another app that shares URLs, choose <strong>Share</strong> → <strong>Save to Bookmarkable</strong>. Check the link and tap <strong>Save link</strong>.</p>
  </div>
</main>
