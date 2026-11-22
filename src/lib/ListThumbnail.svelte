<script lang="ts">
import Icon from "./Icon.svelte";

let { src, fallback }: {
  src?: string;
  fallback: "book" | "link" | "rss";
} = $props();
</script>

<div class="thumbnail-slot" aria-hidden="true">
  <Icon name={fallback} size={18} />
  {#if src}
    {#key src}
      <img class="bookmark-thumbnail" {src} alt="" width="64" height="48"
        loading="lazy" decoding="async" referrerpolicy="no-referrer"
        onerror={(event) => event.currentTarget.setAttribute("hidden", "")}>
    {/key}
  {/if}
</div>
