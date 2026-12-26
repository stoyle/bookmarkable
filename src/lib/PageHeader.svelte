<script lang="ts">
import type { Snippet } from "svelte";
import Icon from "./Icon.svelte";

let {
  title,
  back,
  children,
}: {
  title: string;
  back?: { href: string; label: string };
  children?: Snippet;
} = $props();
</script>

{#if back}
  <a class="button quiet" href={back.href}><Icon name="arrow-left" size={16} /> {back.label}</a>
{/if}
<header class="library-title">
  <h1>{title}</h1>
  {@render children?.()}
</header>

<style>
a {
  margin-block-end: 16px;
}
header {
  margin-block-end: 20px;
}
@media (max-width: 700px) {
  a {
    min-height: 44px;
  }
}
</style>
