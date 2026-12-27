<script lang="ts">
import Icon from "./Icon.svelte";
import type { Collection } from "./collections.ts";
import { libraryUrl, type LibraryFilters } from "./library-url.ts";

let {
  collection,
  tags,
  filters,
}: {
  collection?: Pick<Collection, "id" | "name" | "icon"> | null;
  tags: string[];
  filters?: LibraryFilters;
} = $props();
</script>

{#if collection || tags.length}
  <ul class="tags" aria-label={collection ? "Collection and tags" : "Tags"}>
    {#if collection}
      <li>
        <a
          class="collection-chip"
          href={libraryUrl({ collection: collection.id })}
          aria-label={`Collection: ${collection.name}`}>
          {#if collection.icon}
            <span aria-hidden="true">{collection.icon}</span>
          {:else}
            <Icon name="folder" size={14} />
          {/if}
          {collection.name}
        </a>
      </li>
    {/if}
    {#each tags as tag (tag)}
      <li><a href={libraryUrl({ ...filters, tags: [tag], page: 1 })}>{tag}</a></li>
    {/each}
  </ul>
{/if}

<style>
.tags li {
  min-width: 0;
  max-width: 100%;
}
.tags a {
  position: relative;
  align-items: center;
  overflow-wrap: anywhere;
  max-width: 100%;
}
.collection-chip {
  gap: 5px;
}
.collection-chip :global(svg) {
  flex: none;
}
</style>
