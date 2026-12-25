<script lang="ts">
import type { unreadDestinations } from "./feed-view.ts";
let { links }: { links: ReturnType<typeof unreadDestinations> } = $props();
</script>

{#if links.length}
  <nav aria-label="Continue reading">
    {#each links as link (link.href)}
      <a href={link.href}>Continue reading {link.label} ({link.count} unread)</a>
    {/each}
  </nav>
{/if}

<style>
nav {
  display: grid;
  justify-items: start;
  margin-block: 8px 20px;
}
a {
  display: flex;
  align-items: center;
  min-height: 44px;
  color: var(--green);
  text-underline-offset: 3px;
  overflow-wrap: anywhere;
}
</style>
