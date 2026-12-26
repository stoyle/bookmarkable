<script lang="ts">
import type { PageProps } from "./$types";

let { data }: PageProps = $props();
</script>

<svelte:head>
  <title>{data.document?.title ?? "Policies"} · Bookmarkable</title>
</svelte:head>

<main class="reader">
  <header class="reader-heading">
    <p>
      <a href="/login">Sign in</a>{#if data.document}
        · <a href="/legal">All policies</a>
      {/if}
      · <a href="/contact">Contact</a>
    </p>
    <h1>{data.document?.title ?? "Policies"}</h1>
  </header>
  {#if data.document}
    {#if data.document.html}
      <article class="article-body">{@html data.document.html}</article>
    {:else}
      <p>This instance has yet to publish its {data.document.title.toLowerCase()}.</p>
    {/if}
    {#if data.storagePolicy}
      <section class="article-body" aria-labelledby="article-storage">
        <h2 id="article-storage">Article storage</h2>
        <p>
          Saving a bookmark keeps its link and bookmark details. Bookmarkable may fetch the
          publisher page to keep preview metadata and estimate reading time. When you read in
          Bookmarkable, the current article and nearby articles may be kept briefly in memory to
          make navigation faster. Publisher cache restrictions still apply.
        </p>
        <p>
          Highlighting a live article in Private mode saves the selected text and its location to
          your library. Use Save private copy to keep the full article when the publisher allows it.
          If you enable automatic private copies in Account, Bookmarkable also saves eligible
          articles when you add or import bookmarks and when you open older bookmarks. You can
          remove a saved copy from the reader toolbar.
        </p>
        <p>
          In Account, you can clear private copies while keeping bookmarks and highlighted passages.
          Administrators can see how many bookmarks have saved or pending copies for a URL or
          domain, clear those copies and block future copies. These controls do not remove files you
          have already downloaded.
        </p>
        <p>
          To permanently delete your saved articles, including Trash, use the Danger zone in
          Account. Your account and feeds stay active.
        </p>
      </section>
    {/if}
  {:else}
    <ul>
      {#each data.documents as document (document.slug)}
        <li><a href="/legal/{document.slug}">{document.title}</a></li>
      {/each}
    </ul>
  {/if}
</main>
