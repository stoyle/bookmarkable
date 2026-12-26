<script lang="ts">
import Icon from "./Icon.svelte";

let {
  back,
  frame,
}: {
  back: HTMLAnchorElement;
  frame?: HTMLIFrameElement;
} = $props();

function scrollToTop() {
  back.focus({ preventScroll: true });
  if (frame) {
    frame.contentWindow?.postMessage({ type: "bookmarkable-scroll-top" }, "*");
  } else {
    window.scrollTo({ top: 0, behavior: "instant" });
  }
}
</script>

<button
  type="button"
  class="button icon-only reader-scroll-top"
  aria-label="Back to top"
  title="Back to top"
  onclick={scrollToTop}>
  <Icon name="arrow-up" size={20} />
</button>
