<script lang="ts">
import { assistantPermissions, requiredRead } from "./assistant-permissions.ts";

let { connection, scope }: { connection: string; scope: string } = $props();
let active = $derived(scope.split(" "));
let selection = $state<string[] | null>(null);
let selected = $derived(selection ?? active);
let additions = $derived(selected.filter((value) => !active.includes(value)));
let reductions = $derived(active.filter((value) => !selected.includes(value)));
let copied = $state(false);
let failed = $state(false);

function toggle(value: string, checked: boolean) {
  const next = checked
    ? [...selected, value, requiredRead(value)]
    : selected.filter((item) => item !== value && requiredRead(item) !== value);
  selection = assistantPermissions.map((item) => item.scope).filter((item) => next.includes(item));
  copied = failed = false;
}

let prompt = $derived(
  `Use only the Bookmarkable MCP server. Call connection_access with request set to ${JSON.stringify(
    additions,
  )}. If authorization fails or is unavailable, stop and tell me how to reconnect. Never use browser or computer automation.`,
);

async function copyPrompt() {
  const text = prompt;
  try {
    await navigator.clipboard.writeText(text);
    copied = text === prompt;
  } catch {
    failed = true;
  }
}
</script>

<form method="POST" action="?/restrict">
  <input type="hidden" name="connection" value={connection}>
  <input type="hidden" name="previous" value={scope}>
  <fieldset>
    <legend>Permissions</legend>
    {#each assistantPermissions as item (item.scope)}
      <label>
        <input
          type="checkbox"
          name="scope"
          value={item.scope}
          checked={selected.includes(item.scope)}
          onchange={(event) => toggle(item.scope, event.currentTarget.checked)}>
        <span>{item.label}</span>
        {#if additions.includes(item.scope)}
          <small>Add</small>
        {:else if reductions.includes(item.scope)}
          <small>Remove</small>
        {/if}
      </label>
    {/each}
  </fieldset>
  {#if !selected.length}
    <p>Keep a read permission or <a href="/account#assistants">revoke the connection</a>.</p>
  {:else if additions.length}
    <div class="guide">
      <strong>Approve new access in Bookmarkable</strong>
      {#if !reductions.length}
        <p>
          Some assistants can start authorization from a chat. Copy the request into your assistant.
          Check the permissions on the consent screen and select the changes you want to allow.
        </p>
        <button type="button" class="button quiet" onclick={copyPrompt}>
          {copied ? "Copied" : "Copy permission request"}
        </button>
        <details open={failed}>
          <summary>View request</summary>
          <p>{prompt}</p>
        </details>
      {/if}
      <p>
        {reductions.length
          ? "To replace permissions, revoke this connection in Account first."
          : "If your assistant can’t request access, reconnect manually."}
        Use these scopes in your assistant and approve the new connection.
      </p>
      <code>{selected.join(" ")}</code>
      <p>
        <strong>Using Codex?</strong> If you see “Insufficient scope”, sign in again under
        <strong>Settings → MCP servers</strong>. If you use the Codex CLI, run this command with
        your configured server name in place of <code>bookmarkable</code>.
      </p>
      <code>codex mcp login bookmarkable --scopes {selected.join(",")}</code>
      <p>
        On the consent screen, select the changes you want and choose <strong>Allow access</strong>.
        Restart the server in your assistant if its tool list is out of date.
      </p>
      <p>
        This selection is a preview. Your existing connection keeps its permissions until you
        <a href="/account#assistants">revoke it</a> or it expires.
      </p>
    </div>
  {:else if reductions.length}
    <p>Removing access applies to the next request. Adding it back requires a new approval.</p>
    <button type="submit" class="button">Apply removals</button>
  {:else}
    <p>
      Select more permissions to see how to request access, or uncheck permissions to remove them.
    </p>
  {/if}
</form>

<style>
fieldset {
  border: 0;
  padding: 0;
  margin: 0.8rem 0;
  min-width: 0;
}
legend {
  font-weight: 650;
  padding: 0;
}
label {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding-block: 0.55rem;
  min-height: 44px;
  cursor: pointer;
}
small {
  margin-left: auto;
  color: var(--green);
}
.guide {
  background: var(--accent);
  border-radius: 12px;
  padding: 1rem;
}
.guide p,
details {
  margin-block: 0.6rem;
  overflow-wrap: anywhere;
}
summary {
  color: var(--green);
  cursor: pointer;
  font-weight: 650;
}
code {
  overflow-wrap: anywhere;
  user-select: all;
}
</style>
