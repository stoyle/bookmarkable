<script lang="ts">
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
    <h1>Save from iPhone</h1>
    {#if data.loopback}
      <p class="share-setup-note">
        This address is local to this device. Use a Bookmarkable address your iPhone can reach to
        install the app or set up the shortcut.
      </p>
    {/if}
    <h2>Add Bookmarkable to your Home Screen</h2>
    <ol>
      <li>Open Bookmarkable in <strong>Safari</strong> on your iPhone.</li>
      <li>
        Tap <strong>Share</strong>. Depending on your Safari layout, it may be under the page menu.
      </li>
      <li>
        Tap <strong>Add to Home Screen</strong>. If it’s missing, scroll down to
        <strong>Edit Actions</strong> to add it.
      </li>
      <li>Turn on <strong>Open as Web App</strong> if shown, then tap <strong>Add</strong>.</li>
    </ol>
    <p>Open Bookmarkable from its Home Screen icon. If prompted, sign in with your passkey.</p>
    <h2>Save links from the share sheet</h2>
    <p>Set up this Apple Shortcut once to send links to Bookmarkable from Safari and other apps.</p>
    <ol>
      <li>
        In <strong>Shortcuts</strong>, create a shortcut named
        <strong>Save to Bookmarkable</strong>. In its details, enable
        <strong>Show in Share Sheet</strong> and accept <strong>URLs</strong> and
        <strong>Text</strong>. Some apps share links as text.
      </li>
      <li>
        Add <strong>Get URLs from Input</strong> with <strong>Shortcut Input</strong> as its input.
        Add <strong>Get Item from List</strong> and take the first URL from that result.
      </li>
      <li>Add <strong>URL Encode</strong> and use the item from the previous action.</li>
      <li>
        Add a <strong>Text</strong> action. Paste the address below and insert the result of
        <strong>URL Encode</strong> as a variable immediately after it, on the same line.
      </li>
      <li>
        Add <strong>Open URLs</strong> and pass it the output of the <strong>Text</strong> action.
      </li>
    </ol>
    <label class="share-prefix">
      Capture address for the Text action
      <input value={data.prefix} readonly onclick={(event) => event.currentTarget.select()}>
    </label>
    <button type="button" class="button quiet" onclick={copyPrefix}>Copy address</button>
    <span class="share-copy-status" role="status">{copyStatus}</span>
    <p>
      In Safari or another app that shares links, choose <strong>Share</strong> →
      <strong>Save to Bookmarkable</strong> to save the link to Read later.
    </p>
    {#if !data.loopback}
      <p>
        <a href={data.testCapture} target="_blank" rel="noopener">Save an example link</a> to test
        capture.
      </p>
    {/if}
    <p>
      If the shortcut fails, copy the link from the share sheet and paste it into
      <strong>Save link</strong> in <a href="/read-later">Read later</a>.
    </p>
  </div>
</main>
