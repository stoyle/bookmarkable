<script lang="ts">
import { goto, preloadData } from "$app/navigation";
import { navigating } from "$app/state";
import { type Snippet, tick } from "svelte";
import { listWindowUrl, shiftListWindow } from "./list-window.ts";

let {
  page,
  span,
  hasNext,
  automatic = true,
  paused = false,
  hrefFor,
  children,
}: {
  page: number;
  span: number;
  hasNext: boolean;
  automatic?: boolean;
  paused?: boolean;
  hrefFor: (page: number) => string;
  children: Snippet;
} = $props();

type Direction = -1 | 1;
let start = $state<HTMLAnchorElement>();
let end = $state<HTMLAnchorElement>();
let content: HTMLDivElement;
let loading = $state<Direction>();
let failed = $state<string>();
let current = $derived(listWindowUrl(hrefFor(page), span));

function step(direction: Direction) {
  const next = shiftListWindow(page, span, direction);
  return listWindowUrl(hrefFor(next.page), next.span);
}

function click(event: MouseEvent, direction: Direction) {
  if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  void load(direction, true);
}

async function load(direction: Direction, manual = false) {
  if (loading || paused || navigating.to) return;
  const source = current;
  const destination = step(direction);
  loading = direction;
  failed = undefined;
  try {
    // Leave the existing rows in place on network errors or stale responses.
    const result = await preloadData(destination);
    if (source !== current || !content?.isConnected || paused || navigating.to) return;
    if (result.type !== "loaded" || result.status !== 200) {
      failed = destination;
      return;
    }
    const edge = direction === 1 ? end : start;
    if (!edge) return;
    const bounds = edge.getBoundingClientRect();
    if (!manual && (bounds.top > window.innerHeight + 900 || bounds.bottom < -900)) return;

    // Anchor by the keyed row, not by an assumed height. Text, tags and
    // thumbnails can all change the height of a batch.
    const rows = Array.from(content.querySelectorAll<HTMLElement>("[data-list-row]"));
    const anchor = rows.find((row) => row.getBoundingClientRect().bottom > 0);
    const top = anchor?.getBoundingClientRect().top;
    await goto(destination, { replace: true, reset: false });
    await tick();
    if (current !== destination || !content?.isConnected) return;
    if (anchor?.isConnected && top !== undefined) {
      window.scrollBy({
        top: anchor.getBoundingClientRect().top - top,
        behavior: "instant",
      });
    }
    if (manual) {
      const previous = new Set(rows);
      const added = Array.from(content.querySelectorAll<HTMLElement>("[data-list-row]")).filter(
        (row) => !previous.has(row),
      );
      const first = direction === 1 ? added[0] : added.at(-1);
      first?.querySelector<HTMLElement>("a[data-item-id]")?.focus();
    }
  } catch {
    if (current === source) failed = destination;
  } finally {
    loading = undefined;
  }
}

$effect(() => {
  if (!automatic || loading || paused || !("IntersectionObserver" in window)) return;
  const earlier = start;
  const later = end;
  // Only prepend on the way back up. Direct page links should open where
  // requested, even when the previous link is initially visible.
  let above = false;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.target === earlier) {
          if (!entry.isIntersecting) above = entry.boundingClientRect.top < 0;
          else if (above) void load(-1);
        } else if (entry.isIntersecting) void load(1);
      }
    },
    { rootMargin: "600px 0px" },
  );
  if (earlier && failed !== step(-1)) observer.observe(earlier);
  if (later && failed !== step(1)) observer.observe(later);
  return () => observer.disconnect();
});
</script>

{#if page > 1}
  <div class="more" inert={paused}>
    <a
      class="button quiet"
      href={hrefFor(page - 1)}
      bind:this={start}
      data-sveltekit-preload-data="false"
      onclick={(event) => click(event, -1)}>
      {loading === -1 ? "Loading…" : failed === step(-1) ? "Retry previous" : "Load previous"}
    </a>
  </div>
{/if}
<div class="list-content" bind:this={content}>
  {@render children()}
</div>
{#if hasNext}
  <div class="more" inert={paused}>
    <a
      class="button quiet"
      href={hrefFor(page + span)}
      bind:this={end}
      data-sveltekit-preload-data="false"
      onclick={(event) => click(event, 1)}>
      {loading === 1 ? "Loading…" : failed === step(1) ? "Retry loading" : "Load more"}
    </a>
  </div>
{/if}
<span class="visually-hidden" role="status">
  {#if loading}
    Loading more items…
  {:else if failed === step(1) || failed === step(-1)}
    Couldn’t load items. Try again.
  {/if}
</span>

<style>
.list-content {
  display: contents;
}
.more[inert] {
  visibility: hidden;
}
.more {
  display: flex;
  justify-content: center;
  margin-block: 16px;
}
@media (max-width: 700px) {
  .button {
    min-height: 44px;
  }
}
</style>
