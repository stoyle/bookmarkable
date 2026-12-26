<script lang="ts">
import type { StorageUsage } from "#lib/server/account-usage.ts";

let { usage }: { usage: StorageUsage } = $props();
const countFormat = new Intl.NumberFormat();
const sizeFormat = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 1,
});

function formatStorage(bytes: number) {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${sizeFormat.format(bytes / 1000)} kB`;
  if (bytes < 1_000_000_000) {
    return `${sizeFormat.format(bytes / 1_000_000)} MB`;
  }
  return `${sizeFormat.format(bytes / 1_000_000_000)} GB`;
}
</script>

<span
  >{countFormat.format(usage.bookmarks)} {usage.bookmarks === 1 ? "bookmark" : "bookmarks"} ·
  {formatStorage(usage.bytes)}</span
>
<br>
<span
  >{countFormat.format(usage.feeds)} {usage.feeds === 1 ? "feed" : "feeds"} ·
  {formatStorage(usage.feed_bytes)}</span
>
