<script lang="ts">
import { hideBrokenImage } from "#lib/image-error.ts";
import Icon from "./Icon.svelte";

let {
  src,
  fallback,
  compact = false,
}: {
  src?: string;
  fallback: "book" | "link" | "rss";
  compact?: boolean;
} = $props();
</script>

<div class={["thumbnail-slot", { compact }]} aria-hidden="true">
  <Icon name={fallback} size={18} />
  {#if src}
    {#key src}
      <img
        class="bookmark-thumbnail"
        {src}
        alt=""
        width="64"
        height="48"
        loading="lazy"
        decoding="async"
        referrerpolicy="no-referrer"
        {@attach hideBrokenImage}>
    {/key}
  {/if}
</div>

<style>
.compact img {
  box-sizing: border-box;
  background: var(--accent);
  object-fit: contain;
  padding: 8px;
}
</style>
