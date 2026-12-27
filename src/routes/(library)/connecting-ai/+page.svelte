<script lang="ts">
import AssistantPermissions from "#lib/AssistantPermissions.svelte";
import ChoicePicker from "#lib/ChoicePicker.svelte";
import Icon from "#lib/Icon.svelte";
import { assistantTasks } from "#lib/assistant-tasks.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let setup = $derived(data.setup);
let selected = $state(assistantTasks[0].value);
let task = $derived(assistantTasks.find((item) => item.value === selected) ?? assistantTasks[0]);
let clientId = $state("");
let client = $derived(
  setup.status === "configured"
    ? (setup.clients.find((item) => item.value === clientId) ?? setup.clients[0])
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
  <button
    type="button"
    class="button quiet"
    aria-label={`Copy ${label}`}
    onclick={() => copy(value)}>
    {#if copied === value}
      <Icon name="check" size={15} />Copied
    {:else}
      Copy
    {/if}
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
  {#if failed === value}
    <p role="alert">Select the value above and copy it manually.</p>
  {/if}
{/snippet}

<main class="utility-page information-page">
  <h1>Connecting AI</h1>
  <p class="information-intro">
    Catch up on news, find saved articles or tidy your library with an assistant that supports the
    Model Context Protocol (MCP).
  </p>

  {#if data.isAdmin}
    <p><a href="/admin/connecting-ai">Server setup for administrators</a></p>
  {/if}
  {#if setup.status !== "configured"}
    <aside>
      <strong>AI connections are unavailable</strong>
      <p>
        Ask your administrator to {setup.status === "disabled" ? "enable" : "check"} AI connections.
        Explore the examples below while you wait.
      </p>
    </aside>
  {/if}

  {#if data.assistants.length || form?.message}
    <section id="assistants">
      <h2>Connected assistants</h2>
      {#if form?.message}
        <p role="alert">{form.message}</p>
      {/if}
      {#each data.assistants as assistant (assistant.id)}
        <details class="connection">
          <summary>
            {assistant.client_id.startsWith("dcr:") ? assistant.origin : assistant.client_id} ·
            Manage permissions
          </summary>
          <p class="hint">
            Expires {assistant.expires_at.toISOString().slice(0, 16).replace("T", " ")} UTC ·
            <a href="/account#assistants">Revoke access</a>
          </p>
          {#key assistant.scope}
            <AssistantPermissions connection={assistant.id} scope={assistant.scope} />
          {/key}
        </details>
      {/each}
    </section>
  {/if}

  <section>
    <h2>1. Choose a task</h2>
    <p>
      Pick an example to see the permissions it needs. This page doesn’t grant access. Review
      <a href="#privacy">privacy and copyright</a> before connecting.
    </p>
    <ChoicePicker
      name="task"
      label="Task"
      options={assistantTasks}
      bind:value={selected}
      onchange={resetCopy} />
    <div class="example">
      <p>{task.prompt}</p>
      <button class="button quiet" type="button" onclick={() => copy(task.prompt)}>
        {copied === task.prompt ? "Copied" : "Copy prompt"}
      </button>
      {#if failed === task.prompt}
        <p role="alert">Select the prompt and copy it manually.</p>
      {/if}
    </div>
    <p class="permissions" aria-live="polite">
      <strong>Access needed</strong>
      {#if task.value.split(" ").includes("read")}
        Read your library, including collections, saved text, notes and highlights.
      {/if}
      {task.access ?? ""}
    </p>
  </section>

  <section>
    <h2>2. Add Bookmarkable to your assistant</h2>
    <p>
      Choose an assistant you trust. You can check the connector guides for
      <a href="https://learn.chatgpt.com/docs/extend/mcp?surface=cli" rel="noreferrer"
        >ChatGPT (OpenAI)</a
      >,
      <a
        href="https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities"
        rel="noreferrer"
        >Claude (Anthropic)</a
      >
      or
      <a href="https://docs.mistral.ai/studio/connectors/management" rel="noreferrer">Mistral</a>.
      Support varies by app and plan. Bookmarkable doesn’t verify or preapprove providers.
    </p>
    {#if setup.status === "configured"}
      <p>
        Add a remote MCP server in your assistant’s settings. Name it <strong>Bookmarkable</strong>.
        Choose <strong>Streamable HTTP</strong> and <strong>OAuth</strong>.
      </p>
      {#if setup.local || data.developmentSession}
        <p class="hint">
          Local setup requires an assistant that can reach this server and a real passkey sign-in. A
          development session cannot approve access.
        </p>
      {/if}
      {#if setup.automatic}
        <p>
          Choose automatic client registration. Paste the server URL and enter the scopes if
          prompted. Your assistant supplies its own callback URL.
        </p>
      {/if}
      <div class="settings">
        {@render setting("Server URL", setup.endpoint)}
        {@render setting("Scopes", task.value)}
      </div>
      {#if client}
        <details open={!setup.automatic}>
          <summary>Use a registered client ID</summary>
          {#if setup.clients.length > 1}
            <ChoicePicker
              name="client"
              label="Registered client"
              options={setup.clients}
              value={client.value}
              onchange={(value) => {
                clientId = value;
                resetCopy();
              }} />
          {/if}
          {@render setting("Client ID", client.value)}
          <p>
            Check that your assistant’s callback uses <strong>{client.origin}</strong> and matches
            the registered address exactly.
          </p>
        </details>
      {/if}
    {:else}
      {@render setting("Scopes", task.value)}
    {/if}
    <details>
      <summary>What if my assistant asks for more settings?</summary>
      <p>
        Choose a public client with PKCE (S256). Leave the client secret blank. Use the server URL
        as the OAuth resource. Enter scopes separated by spaces.
      </p>
      <p>
        Clients that require a secret, multiple callback URLs or refresh tokens won’t work. If your
        assistant sends no scopes, Bookmarkable defaults to library access. Cancel if you only want
        feeds.
      </p>
    </details>
    <aside>
      <strong>Using ChatGPT desktop? Choose Codex → Local.</strong>
      <p>
        Go to <strong>Settings → MCP servers → Add server</strong>. Save Bookmarkable, select
        <strong>Restart</strong> and choose <strong>Authenticate</strong> if prompted.
      </p>
      <p>
        Open a local project in Codex and type <code>/mcp</code> to check the connection.
        Bookmarkable can be connected here without appearing in ChatGPT’s <code>@</code> menu.
      </p>
      <p>
        Cloud sessions may show <strong>Unavailable</strong> even after sign-in. If that happens,
        try the same prompt in a new local Codex session.
      </p>
    </aside>
  </section>

  <section>
    <h2>3. Confirm access and try the prompt</h2>
    <p>
      Choose <strong>Connect</strong> in your assistant. Sign in to Bookmarkable with your passkey.
      Check the account and requested access. Compare the callback address with your assistant’s
      instructions. Cancel if anything looks unfamiliar.
    </p>
    <p>
      If both library and feed access are requested, choose what to share. Leave all changes
      unchecked for read-only access. Select only the changes you want to allow, then choose
      <strong>Allow access</strong>. Paste the example prompt into your assistant.
    </p>
    <p>
      If a tool is missing, ask your assistant to check <code>connection_access</code>. It should
      explain what’s missing and stop. Don’t approve browser or computer use to work around missing
      access.
    </p>
    <p>
      Permission to make changes lasts for the whole connection. Turn on approval for each action in
      your assistant if you want to confirm changes individually.
    </p>
    <p>
      Access lasts up to 24 hours and ends if you sign out of that session. Once connected, you can
      remove permissions under Connected assistants. Reconnect to renew or add access. To disconnect
      sooner, open <a href="/account#assistants">Account → Connected assistants</a> and choose
      <strong>Revoke access</strong>.
    </p>
  </section>

  <section>
    <h2 id="privacy">Privacy and copyright</h2>
    <p>
      Your assistant’s provider may receive private links, feed text or saved articles. Check how it
      stores and uses your data. Revoking access cannot recall content already sent.
    </p>
    <p>
      Permission to read an article doesn’t necessarily cover sending it to an AI provider or
      publishing its text. Check the publisher’s terms and local copyright rules, which vary by
      country. If you’re unsure, leave that access off.
    </p>
    <p>
      For material you may use, ask for short summaries with links to the original sources. Check
      the result for long quotations before sharing it. A link or credit alone doesn’t grant
      permission.
    </p>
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
  margin-top: 0.5rem;
}
aside p:last-child {
  margin-bottom: 0;
}
.example {
  margin-block: 0.8rem;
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
  margin-block: 0.85rem;
}
.setting {
  display: flex;
  gap: 0.7rem;
  align-items: center;
  justify-content: space-between;
  border-top: 1px solid var(--line);
  padding-block: 0.7rem;
}
.setting:last-child {
  border-bottom: 1px solid var(--line);
}
.setting strong {
  font-size: 0.9rem;
}
code {
  overflow-wrap: anywhere;
  font-size: 0.94em;
}
.setting code {
  display: block;
  user-select: all;
  margin-top: 0.28rem;
}
.connection {
  border-top: 1px solid var(--line);
  padding-block: 0.8rem;
  overflow-wrap: anywhere;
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
