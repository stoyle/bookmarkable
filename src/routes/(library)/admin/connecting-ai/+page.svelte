<script lang="ts">
import type { PageProps } from "./$types";
let { data }: PageProps = $props();
let setup = $derived(data.setup);
</script>

<svelte:head>
  <title>AI server setup · Bookmarkable</title>
</svelte:head>
<main class="utility-page information-page">
  <h1>AI server setup</h1>
  <p class="information-intro">
    Enable connections once for this instance. Each user chooses their own assistant and approves
    its access.
  </p>
  <section>
    <h2>Current status</h2>
    {#if setup.status === "invalid"}
      <p>
        Check the public origin and client configuration. Reload this page on the canonical domain.
      </p>
    {:else}
      <p>
        <strong
          >{setup.status === "disabled"
            ? "Off"
            : setup.automatic
              ? "Users can choose their assistant"
              : "Registered clients only"}</strong
        >
      </p>
      <p>Server URL <code>{setup.origin}/mcp</code></p>
    {/if}
  </section>
  <section>
    <h2>1. Configure the service</h2>
    <p>
      Set these environment variables on every replica. Use your public HTTPS origin without a
      trailing slash.
    </p>
    {#if setup.status !== "invalid" && setup.origin.startsWith("https://")}
      <code>ORIGIN={setup.origin}</code><br>
    {:else}
      <p>
        Set <code>ORIGIN</code> to the production domain. Local addresses only work for development.
      </p>
    {/if}
    <code>MCP_ENABLED=true</code>
    <p>
      This allows public OAuth clients to register automatically. Registration grants no account
      access. Users must verify the assistant’s callback domain and approve each connection.
    </p>
    <p>
      Leave <code>MCP_CLIENTS</code> unset unless you need fixed client IDs. To allow only fixed
      clients, set it to a JSON object mapping client IDs to exact callback URLs and omit
      <code>MCP_ENABLED</code>. The assistant provides the callback URL.
    </p>
  </section>
  <section>
    <h2>2. Restart and check</h2>
    <p>
      Run migrations and restart all replicas with the production container or
      <code>pnpm run start</code>. Forward <code>/mcp</code>, <code>/oauth/</code> and
      <code>/.well-known/</code> routes and the Authorization header through your proxy.
    </p>
    <p>
      Reload this page to check the status. Then follow the
      <a href="/connecting-ai">user connection guide</a> to test with read-only access.
    </p>
    <p>
      To turn off all connections, unset both MCP settings above and restart. Revoke existing grants
      before re-enabling if you want users to reconnect.
    </p>
  </section>
</main>
<style>
code {
  overflow-wrap: anywhere;
  user-select: all;
}
</style>
