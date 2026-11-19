<script lang="ts">
import SharedBookmark from "#lib/SharedBookmark.svelte";
import type { PageProps } from "./$types";

let { data }: PageProps = $props();
</script>

<svelte:head>
  <title>Shared bookmark · Bookmarkable</title>
</svelte:head>

<main class="reader">
  <SharedBookmark share={data.share} />
</main>
