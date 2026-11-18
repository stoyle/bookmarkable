<script lang="ts">
import { page } from "$app/state";
import Icon from "#lib/Icon.svelte";

let { children } = $props();
const pages = [
  { href: "/about/how-it-works", label: "How this works" },
  { href: "/about/comparison", label: "How this compares" },
];
</script>

<main class="utility-page information-page">
  <a class="capture-back" href="/"><Icon name="arrow-left" size={16} /> Library</a>
  <nav class="utility-nav information-nav" aria-label="About Bookmarkable">
    {#each pages as item (item.href)}
      <a href={item.href} aria-current={page.url.pathname === item.href ? "page" : undefined}>{item.label}</a>
    {/each}
  </nav>
  {@render children()}
</main>
