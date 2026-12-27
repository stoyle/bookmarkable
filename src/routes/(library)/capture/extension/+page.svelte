<script lang="ts">
import { page } from "$app/state";
import PageHeader from "#lib/PageHeader.svelte";
import Icon from "#lib/Icon.svelte";
const origin = $derived(page.url.origin);
</script>

<svelte:head><title>Browser extension · Bookmarkable</title></svelte:head>
<main class="utility-page extension">
  <PageHeader title="Browser extension" back={{ href: "/library", label: "Library" }} />
  <p>
    Save the current tab to <strong>{origin}</strong> with a toolbar button. The editor stays open
    so you can choose a collection, edit tags or take the link out of Read later.
  </p>
  {#if ["localhost", "127.0.0.1", "[::1]"].includes(page.url.hostname)}
    <p class="local">
      This download connects to the local app on this computer. Keep the server running while you
      use the extension. For another site, download it from that site instead.
    </p>
  {/if}
  <h2>Install manually</h2>
  <p>
    These are unsigned developer builds. Download and unzip the file for your browser, then follow
    the steps below.
  </p>
  <section>
    <h3>Chrome, Helium and other Chromium browsers</h3>
    <a class="button quiet" download href="/capture/extension/chromium"
      ><Icon name="download" size={16} />Download for Chromium</a
    >
    <ol>
      <li>
        Open <code>chrome://extensions</code> in a new tab and enable
        <strong>Developer mode</strong>.
      </li>
      <li>
        Choose <strong>Load unpacked</strong> and select the folder containing
        <code>manifest.json</code>. Keep this folder in place.
      </li>
      <li>Open the Extensions menu and pin <strong>Bookmarkable</strong> to the toolbar.</li>
    </ol>
  </section>
  <section>
    <h3>Firefox and Zen</h3>
    <a class="button quiet" download href="/capture/extension/firefox"
      ><Icon name="download" size={16} />Download for Firefox</a
    >
    <ol>
      <li>Open <code>about:debugging</code> and choose <strong>This Firefox</strong>.</li>
      <li>
        Choose <strong>Load Temporary Add-on</strong> and select <code>manifest.json</code> in the
        unzipped folder.
      </li>
    </ol>
    <p>Repeat these steps after restarting the browser.</p>
  </section>
  <h2>Keyboard shortcuts</h2>
  <p>
    <kbd>Alt + Shift + S</kbd> saves the active tab. <kbd>Alt + Shift + B</kbd> opens
    <a href="/library?layout=bookmarks">Bookmarks</a>. On Mac, use Option for Alt. Change
    conflicting shortcuts in your browser’s extension settings.
  </p>
  <p>
    Saving shares the page URL and title with this site. The extension uses your existing sign-in.
    It has no access to your browser’s bookmarks or history.
  </p>
</main>
<style>
.extension {
  max-width: 44rem;
  overflow-wrap: anywhere;
  line-height: 1.5;
}
.local {
  padding: 12px;
  background: var(--accent);
  border-radius: 8px;
}
section a {
  margin-top: 10px;
}
ol {
  padding-inline-start: 1.4em;
  margin: 12px 0 0;
}
li + li {
  margin-top: 5px;
}
section {
  padding: 16px 0;
  border-top: 1px solid var(--line);
}
h2 {
  font: 400 32px / 1.1 var(--serif);
  margin: 26px 0 12px;
}
h3 {
  font-size: 17px;
  margin: 0;
}
p {
  margin: 8px 0 14px;
}
code,
kbd {
  background: var(--accent);
  padding: 2px 4px;
  border-radius: 4px;
  font-size: 0.9em;
}
</style>
