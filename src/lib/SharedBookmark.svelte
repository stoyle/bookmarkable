<script lang="ts">
import Icon from "./Icon.svelte";
import type { SharedBookmark } from "./shared-bookmark.ts";

let { share }: { share: SharedBookmark } = $props();
</script>

<article class="shared-bookmark">
  <header class="reader-heading">
    <h1>Shared bookmark</h1>
    <a class="source-link" href={share.source_url} target="_blank" rel="noreferrer noopener">
      <Icon name="external" size={16} /> {share.source_url}
    </a>
  </header>
  {#if share.passages.length}
    <ol class="shared-passages">
      {#each share.passages as passage}
        <li>
          <blockquote>{passage.quote}</blockquote>
          {#if passage.note}<p>{passage.note}</p>{/if}
        </li>
      {/each}
    </ol>
  {/if}
</article>

<style>
.source-link {
  overflow-wrap: anywhere;
}
.shared-passages {
  display: grid;
  gap: 1rem;
  list-style: none;
  padding: 0;
}
.shared-passages li {
  border-inline-start: 2px solid var(--line);
  padding-inline-start: 1rem;
  overflow-wrap: anywhere;
}
.shared-passages blockquote,
.shared-passages p {
  margin: 0;
  white-space: pre-wrap;
}
.shared-passages p {
  margin-block-start: .5rem;
  color: var(--muted);
}
</style>
