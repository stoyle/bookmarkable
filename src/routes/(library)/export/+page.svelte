<script lang="ts">
import PageHeader from "#lib/PageHeader.svelte";
import Icon from "#lib/Icon.svelte";
import type { PageProps } from "./$types";

let { data }: PageProps = $props();
const sizes = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

function formatSize(bytes: number) {
  if (bytes < 1000) return `${sizes.format(bytes)} B`;
  if (bytes < 1_000_000) return `${sizes.format(bytes / 1000)} kB`;
  if (bytes < 1_000_000_000) return `${sizes.format(bytes / 1_000_000)} MB`;
  return `${sizes.format(bytes / 1_000_000_000)} GB`;
}
</script>

<svelte:head>
  <title>Export library · Bookmarkable</title>
</svelte:head>

<main class="utility-page">
  <PageHeader title="Export library" />
  <p>
    Download a copy of your library as a JSON file. It includes bookmarks, tags, notes, saved
    searches, reading progress, highlights, and saved article versions.
  </p>
  <p>
    The export includes items still in Trash. It keeps links to publisher images and other assets.
  </p>
  <p>
    <strong>Estimated download size</strong><br>
    {data.estimatedBytes === null ? "Size estimate unavailable" : formatSize(data.estimatedBytes)}
  </p>
  <a class="button primary" href="/export/download" download>
    <Icon name="download" size={17} /> Export as JSON
  </a>
  <section class="feed-export" aria-labelledby="feed-export-title">
    <h2 id="feed-export-title">Feed subscriptions</h2>
    <p>
      Download your feed subscriptions and their folders in OPML format for another feed reader.
    </p>
    <a class="button quiet" href="/export/feeds" download>
      <Icon name="download" size={17} /> Export feeds as OPML
    </a>
  </section>
</main>

<style>
.feed-export {
  margin-top: 28px;
  padding-top: 20px;
  border-top: 1px solid var(--line);
}
</style>
