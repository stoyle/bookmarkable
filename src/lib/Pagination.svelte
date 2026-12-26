<script lang="ts">
import Icon from "./Icon.svelte";
let {
  page,
  pages,
  hasNext,
  hrefFor,
  label = "Pagination",
}: {
  page: number;
  pages?: number;
  hasNext?: boolean;
  hrefFor: (page: number) => string;
  label?: string;
} = $props();
const showNext = $derived(hasNext ?? (pages !== undefined && page < pages));
</script>

{#if page > 1 || showNext}
  <nav class="pagination" aria-label={label}>
    {#if page > 1}
      <a class="button quiet" href={hrefFor(page - 1)}
        ><Icon name="arrow-left" size={16} /> Previous</a
      >
    {/if}
    <span>Page {page}{pages ? ` of ${pages}` : ""}</span>
    {#if showNext}
      <a class="button quiet" href={hrefFor(page + 1)}
        >Next <Icon name="arrow-right" size={16} /></a
      >
    {/if}
  </nav>
{/if}

<style>
.pagination {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 24px;
  color: var(--muted);
  font-size: 14px;
}
@media (max-width: 700px) {
  .button {
    min-height: 44px;
    padding-inline: 6px;
  }
}
</style>
