<script lang="ts">
let {
  previous,
  next,
  feed = false,
  nextUnread = true,
  mobile = false,
  position = null,
}: {
  previous: string | null;
  next: string | null;
  feed?: boolean;
  nextUnread?: boolean;
  mobile?: boolean;
  position?: { index: number; total: number } | null;
} = $props();

const previousLabel = $derived(feed ? "Previous feed item" : "Previous article");
const nextLabel = $derived(
  feed ? (nextUnread ? "Next unread feed item" : "Next feed item") : "Next article",
);
</script>

{#if previous || next || position}
  <nav
    class={[
      "reader-neighbors",
      { "reader-neighbors-mobile": mobile, "with-list-position": position },
    ]}
    aria-label={feed ? "Browse feed items" : "Browse articles"}>
    {#if previous}
      <a
        class={["button reader-neighbor-previous", { "icon-only": !mobile, quiet: mobile }]}
        href={previous}
        aria-label={previousLabel}
        title={previousLabel}
        aria-keyshortcuts="P ArrowLeft"
        data-sveltekit-preload-data="tap">
        <span class="reader-chevron previous" aria-hidden="true"></span>
        {#if mobile}
          <span>Previous</span>
        {/if}
      </a>
    {/if}
    {#if position}
      <span class="reader-list-position">
        <span aria-hidden="true">{position.index} / {position.total}</span>
        <span class="visually-hidden">Item {position.index} of {position.total}</span>
      </span>
    {/if}
    {#if next}
      <a
        class={["button reader-neighbor-next", { "icon-only": !mobile, quiet: mobile }]}
        href={next}
        aria-label={nextLabel}
        title={nextLabel}
        aria-keyshortcuts="N ArrowRight"
        data-sveltekit-preload-data="tap">
        {#if mobile}
          <span>{feed && nextUnread ? "Next unread" : "Next"}</span>
        {/if}
        <span class="reader-chevron" aria-hidden="true"></span>
      </a>
    {/if}
  </nav>
{/if}
