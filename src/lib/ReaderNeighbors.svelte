<script lang="ts">
let {
  previous,
  next,
  feed = false,
  nextUnread = true,
  mobile = false,
}: {
  previous: string | null;
  next: string | null;
  feed?: boolean;
  nextUnread?: boolean;
  mobile?: boolean;
} = $props();

const previousLabel = $derived(
  feed ? "Previous feed item" : "Previous article",
);
const nextLabel = $derived(
  feed
    ? (nextUnread ? "Next unread feed item" : "Next feed item")
    : "Next article",
);
</script>

{#if previous || next}
  <nav class="reader-neighbors" class:reader-neighbors-mobile={mobile}
  aria-label={feed ? "Browse feed items" : "Browse articles"}>
    {#if previous}
      <a class="button reader-neighbor-previous" class:icon-only={!mobile} class:quiet={mobile} href={previous}
        aria-label={previousLabel} title={previousLabel} aria-keyshortcuts="P ArrowLeft"
        data-sveltekit-preload-data="tap">
        <span class="reader-chevron previous" aria-hidden="true"></span>
        {#if mobile}<span>Previous</span>{/if}
      </a>
    {/if}
    {#if next}
      <a class="button reader-neighbor-next" class:icon-only={!mobile} class:quiet={mobile} href={next}
        aria-label={nextLabel} title={nextLabel} aria-keyshortcuts="N ArrowRight"
        data-sveltekit-preload-data="tap">
        {#if mobile}<span>{feed && nextUnread ? "Next unread" : "Next"}</span>{/if}
        <span class="reader-chevron" aria-hidden="true"></span>
      </a>
    {/if}
  </nav>
{/if}
