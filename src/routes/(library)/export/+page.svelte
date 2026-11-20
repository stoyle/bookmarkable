<script lang="ts">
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
  <h1>Export library</h1>
  <p>Download a copy of your library as a JSON file. It includes bookmarks, tags, notes, saved searches, reading progress, highlights, and saved article versions.</p>
  <p>The export includes archived bookmarks and items still in Trash. It keeps links to publisher images and other assets.</p>
  <p><strong>Estimated download size</strong><br>
    {data.estimatedBytes === null ? "Size estimate unavailable" : formatSize(data.estimatedBytes)}
  </p>
  <a class="button primary" href="/export/download" download>
    <Icon name="download" size={17} /> Export as JSON
  </a>
</main>
