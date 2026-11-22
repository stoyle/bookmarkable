<script lang="ts">
import type { PageProps } from "./$types";

let { data }: PageProps = $props();
</script>

<svelte:head>
  <title>{data.document?.title ?? "Policies"} · Bookmarkable</title>
</svelte:head>

<main class="reader">
  <header class="reader-heading">
    <p><a href="/login">Sign in</a>{#if data.document} · <a href="/legal">All policies</a>{/if} · <a href="/contact">Contact</a></p>
    <h1>{data.document?.title ?? "Policies"}</h1>
  </header>
  {#if data.document}
    {#if data.document.html}
      <article class="article-body">{@html data.document.html}</article>
    {:else}
      <p>This instance has yet to publish its {data.document.title.toLowerCase()}.</p>
    {/if}
  {:else}
    <ul>
      {#each data.documents as document (document.slug)}
        <li><a href="/legal/{document.slug}">{document.title}</a></li>
      {/each}
    </ul>
  {/if}
</main>
