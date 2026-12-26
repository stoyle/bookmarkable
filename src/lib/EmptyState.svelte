<script lang="ts">
import type { ComponentProps, Snippet } from "svelte";
import Icon from "./Icon.svelte";

let {
  icon,
  title,
  compact = false,
  children,
}: {
  icon: ComponentProps<typeof Icon>["name"];
  title: string;
  compact?: boolean;
  children?: Snippet;
} = $props();
</script>

{#if compact}
  <div class="empty-compact">
    <Icon name={icon} size={18} />
    <div>{title}{@render children?.()}</div>
  </div>
{:else}
  <section class="empty" aria-label={title}>
    <span class="empty-icon"><Icon name={icon} size={24} /></span>
    <h2>{title}</h2>
    {@render children?.()}
  </section>
{/if}

<style>
.empty-compact {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-block: 16px;
  color: var(--muted);
  font-size: 14px;
}
.empty-compact :global(svg) {
  flex-shrink: 0;
  color: var(--green);
}
</style>
