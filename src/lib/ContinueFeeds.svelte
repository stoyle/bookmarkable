<script lang="ts">
import type { unreadDestinations } from "./feed-view.ts";
let {
  links,
  onclick,
}: {
  links: ReturnType<typeof unreadDestinations>;
  onclick?: (event: MouseEvent & { currentTarget: HTMLAnchorElement }) => void;
} = $props();
const headingId = $props.id();
</script>

{#if links.length}
  <!-- The reading queue saves its final unread items on click, after a hover preload. -->
  <nav aria-labelledby={headingId} data-sveltekit-preload-data={onclick ? "off" : undefined}>
    <header>
      <h2 id={headingId}>Continue reading</h2>
      <span aria-hidden="true">Unread</span>
    </header>
    <ul>
      {#each links as link (link.href)}
        <li>
          <a href={link.href} {onclick}>
            <span>{link.label}</span>
            <span class="unread-badge"
              >{link.count}<span class="visually-hidden">&nbsp;unread</span></span
            >
          </a>
        </li>
      {/each}
    </ul>
  </nav>
{/if}

<style>
nav {
  max-width: 32rem;
  margin-block: 24px 20px;
  text-align: start;
}
header,
a {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
header {
  padding-block-end: 8px;
  color: var(--muted);
  font-size: 13px;
}
h2 {
  margin: 0;
  color: var(--ink);
  font-size: 1rem;
  font-weight: 650;
}
ul {
  list-style: none;
  margin: 0;
  padding: 0;
}
li {
  border-top: 1px solid var(--line);
}
a {
  min-height: 44px;
  padding-block: 6px;
  text-decoration: none;
  overflow-wrap: anywhere;
}
a:is(:hover, :focus-visible) > :first-child {
  text-decoration: underline;
}
.unread-badge {
  flex: none;
  font-size: 13px;
  padding: 3px 8px;
}
</style>
