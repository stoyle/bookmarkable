<script lang="ts">
import ChoicePicker from "#lib/ChoicePicker.svelte";
import Icon from "#lib/Icon.svelte";
import { assistantTasks } from "#lib/assistant-tasks.ts";
import type { PageProps } from "./$types";

let { data }: PageProps = $props();
let setup = $derived(data.setup);
let selected = $state(assistantTasks[0].value);
let task = $derived(
  assistantTasks.find((item) => item.value === selected) ?? assistantTasks[0],
);
let clientId = $state("");
let client = $derived(
  setup.status === "configured"
    ? setup.clients.find((item) => item.value === clientId) ?? setup.clients[0]
    : undefined,
);
let copied = $state("");
let failed = $state("");

function resetCopy() {
  copied = "";
  failed = "";
}

async function copy(value: string) {
  resetCopy();
  try {
    await navigator.clipboard.writeText(value);
    copied = value;
  } catch {
    failed = value;
  }
}
</script>

<svelte:head>
  <title>Connecting AI · Bookmarkable</title>
</svelte:head>

{#snippet copyButton(label: string, value: string)}
  <button type="button" class="button quiet" aria-label={`Copy ${label}`}
  onclick={() => copy(value)}>
    {#if copied === value}<Icon name="check" size={15} />Copied{:else}Copy{/if}
  </button>
{/snippet}

{#snippet setting(label: string, value: string)}
  <div class="setting">
    <div>
      <strong>{label}</strong>
      <code>{value}</code>
    </div>
    {@render copyButton(label, value)}
  </div>
  {#if failed === value}<p
  role="alert">Select the value above and copy it manually.</p>{/if}
{/snippet}

<main class="utility-page information-page">
  <h1>Connecting AI</h1>
  <p class="information-intro">Catch up on news, find saved articles or tidy your library with an assistant that supports the Model Context Protocol (MCP).</p>

  {#if setup.status !== "configured"}
    <aside>
      <strong>{setup.status === "disabled" ? "AI connections are off on this server" : "AI connections need attention"}</strong>
      {#if data.isAdmin}
        <p>Register a trusted assistant before anyone can connect. You can still explore the examples below.</p>
        <details>
          <summary>Server setup</summary>
          <p>Get the exact OAuth callback URL from the assistant. Choose a public client ID and set <code>MCP_CLIENTS</code> on the server. Replace both example values.</p>
          <code>{'{"desktop":"http://127.0.0.1:4777/callback"}'}</code>
          <p>Use HTTPS for remote callbacks. Set <code>ORIGIN</code> to your public HTTPS address, restart all replicas and reload this page. Use the production start script or container.</p>
        </details>
      {:else}
        <p>Ask your Bookmarkable administrator to enable MCP and register your assistant’s OAuth callback URL. You can still explore the examples below.</p>
      {/if}
    </aside>
  {/if}

  <section>
    <h2>1. Choose a task</h2>
    <p>Pick an example to see the permissions it needs. This page doesn’t grant access. Review <a href="#privacy">privacy and copyright</a> before connecting.</p>
    <ChoicePicker name="task" label="Task" options={assistantTasks} bind:value={selected} onchange={resetCopy} />
    <div class="example">
      <p>{task.prompt}</p>
      <button class="button quiet" type="button" onclick={() => copy(task.prompt)}>
        {copied === task.prompt ? "Copied" : "Copy prompt"}
      </button>
      {#if failed === task.prompt}<p role="alert">Select the prompt and copy it manually.</p>{/if}
    </div>
    <p class="permissions" aria-live="polite">
      <strong>Access needed</strong>
      {#if task.value.split(" ").includes("read")}Read your library, including saved text, notes and highlights.{/if}
      {task.access ?? ""}
    </p>
  </section>

  <section>
    <h2>2. Add Bookmarkable to your assistant</h2>
    <p>In your assistant’s settings, add a remote MCP server. Name it <strong>Bookmarkable</strong>. Choose <strong>Streamable HTTP</strong> and <strong>OAuth</strong>. Copy the settings below into the matching fields.</p>
    {#if setup.status === "configured" && client}
      {#if setup.local || data.developmentSession}
        <p class="hint">Local setup requires an assistant that can reach this server and a real passkey sign-in. A development session cannot approve access.</p>
      {/if}
      {#if setup.clients.length > 1}
        <p>Choose the client ID registered for your assistant. If you’re unsure, ask your administrator.</p>
        <ChoicePicker name="client" label="Registered client" options={setup.clients} value={client.value}
          onchange={(value) => { clientId = value; resetCopy(); }} />
      {/if}
      <div class="settings">
        {@render setting("Server URL", setup.endpoint)}
        {@render setting("Client ID", client.value)}
        {@render setting("Scopes", task.value)}
      </div>
      <p>Check that your assistant’s callback uses <strong>{client.origin}</strong>. Its full callback URL must match the one your administrator registered.</p>
    {:else}
      <p>Wait for your administrator to enable the connection. The server URL and client ID will appear here.</p>
      {@render setting("Scopes", task.value)}
    {/if}
    <details>
      <summary>What if my assistant asks for more settings?</summary>
      <p>Choose a public client with PKCE (S256). Leave the client secret blank. Use the server URL as the OAuth resource. Enter scopes separated by spaces.</p>
      <p>Clients that require a secret or automatic registration won’t work. If your assistant sends no scopes, Bookmarkable defaults to library access. Cancel if you only want feeds.</p>
    </details>
  </section>

  <section>
    <h2>3. Confirm access and try the prompt</h2>
    <p>Choose <strong>Connect</strong> in your assistant. Sign in to Bookmarkable with your passkey. Check the account, client ID, callback and requested access. Cancel if anything looks unfamiliar.</p>
    <p>Leave the boxes unchecked for read-only access. Select only the changes you want to allow, then choose <strong>Allow access</strong>. Paste the example prompt into your assistant.</p>
    <p>Permission to make changes lasts for the whole connection. Turn on approval for each action in your assistant if you want to confirm changes individually.</p>
    <p>Access lasts up to 24 hours and ends if you sign out of that session. Reconnect to renew or change permissions. To disconnect sooner, open <a href="/account#assistants">Account → Connected assistants</a> and choose <strong>Revoke access</strong>.</p>
  </section>

  <section>
    <h2 id="privacy">Privacy and copyright</h2>
    <p>Your assistant’s provider may receive private links, feed text or saved articles. Check how it stores and uses your data. Revoking access cannot recall content already sent.</p>
    <p>Permission to read an article doesn’t necessarily cover sending it to an AI provider or publishing its text. Check the publisher’s terms and local copyright rules, which vary by country. If you’re unsure, leave that access off.</p>
    <p>For material you may use, ask for short summaries with links to the original sources. Check the result for long quotations before sharing it. A link or credit alone doesn’t grant permission.</p>
  </section>
  <span class="visually-hidden" role="status">{copied ? "Copied to clipboard." : ""}</span>
</main>

<style>
aside,
.example {
  padding: 1rem;
  background: var(--accent);
  border-radius: 12px;
}
aside {
  margin-top: 1.25rem;
}
aside p,
details p {
  margin-top: .5rem;
}
aside p:last-child {
  margin-bottom: 0;
}
.example {
  margin-block: .8rem;
}
.permissions,
.hint {
  color: var(--muted);
}
.permissions strong {
  display: block;
  color: var(--ink);
}
.settings {
  margin-block: .85rem;
}
.setting {
  display: flex;
  gap: .7rem;
  align-items: center;
  justify-content: space-between;
  border-top: 1px solid var(--line);
  padding-block: .7rem;
}
.setting:last-child {
  border-bottom: 1px solid var(--line);
}
.setting strong {
  font-size: .9rem;
}
code {
  overflow-wrap: anywhere;
  font-size: .94em;
}
.setting code,
aside > details > code {
  display: block;
  user-select: all;
  margin-top: .28rem;
}
summary {
  cursor: pointer;
  font-weight: 650;
  color: var(--green);
}
p {
  overflow-wrap: anywhere;
}
@media (max-width: 700px) {
  .button {
    min-height: 42px;
  }
}
</style>
