<script module lang="ts">
const localTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

// Reuse one formatter across rows, including infinite scroll batches.
let cached: { zone: string; format: Intl.DateTimeFormat } | undefined;
function formatter(zone: string) {
  if (cached?.zone !== zone) {
    cached = {
      zone,
      format: new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: zone,
      }),
    };
  }
  return cached.format;
}
</script>

<script lang="ts">
import { onMount } from "svelte";

let {
  value,
  published,
  timeZone,
}: {
  value: string | Date;
  published: boolean;
  timeZone?: string;
} = $props();

let localZone = $state("UTC");
onMount(() => {
  localZone = localTimeZone;
});
let zone = $derived(timeZone ?? localZone);
let date = $derived(typeof value === "string" ? new Date(value) : value);
let label = $derived(formatter(zone).format(date));
</script>

<span class="feed-time"
  ><span aria-hidden="true">·</span>
  <time datetime={date.toISOString()} title={`${published ? "Published" : "First seen"} · ${zone}`}>
    {published ? label : `First seen ${label}`}
  </time>
</span>

<style>
.feed-time {
  display: inline-flex;
  gap: inherit;
  white-space: nowrap;
}
</style>
