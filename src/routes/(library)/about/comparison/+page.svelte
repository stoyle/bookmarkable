<script lang="ts">
const comparisons = [
  {
    name: "Pinboard",
    description:
      "A lightweight bookmarking service and personal archive. Its exports are a direct way to bring an existing link library into Bookmarkable.",
    source: "https://blog.pinboard.in/",
  },
  {
    name: "Instapaper",
    description:
      "A dedicated read-later service with mobile listening playlists, a PDF reader, and Kindle integration on its Premium plan.",
    source: "https://www.instapaper.com/premium",
  },
  {
    name: "Capd",
    description:
      "A Mac-native library with keyboard-first capture and search across links, notes, selections, and text recognized in images.",
    source: "https://capd.jxd.dev/",
  },
  {
    name: "Readwise Reader",
    description:
      "A reading inbox for articles, email newsletters, RSS, PDFs, and EPUBs, with text-to-speech and highlights that can sync to note-taking tools.",
    source: "https://docs.readwise.io/reader",
  },
  {
    name: "Raindrop.io",
    description:
      "A bookmark manager with nested collections and tools for finding duplicates and broken links.",
    source: "https://raindrop.io/",
  },
  {
    name: "Linkwarden",
    description:
      "Web preservation with self-contained HTML, full-page screenshots, and PDF copies.",
    source: "https://docs.linkwarden.app/usage/preservation",
  },
  {
    name: "Karakeep",
    description:
      "A self-hostable library for links, notes, and files, with semantic search, automatic tagging, and searchable text from images.",
    source: "https://github.com/karakeep-app/karakeep#features",
  },
  {
    name: "Matter",
    description:
      "A reading app with offline access, text-to-speech, and a way to send articles to Kindle.",
    source: "https://apps.apple.com/us/app/matter-reading-app/id1501592184",
  },
  {
    name: "GoodLinks",
    description:
      "A reader for iPhone, iPad, and Mac, with Apple Shortcuts actions for saving links, finding highlights, and opening views.",
    source: "https://goodlinks.app/",
  },
  {
    name: "Obsidian Web Clipper",
    description:
      "A browser clipper that saves pages and selections as Markdown files, with templates that can pick out useful fields from a site.",
    source: "https://obsidian.md/clipper",
  },
];
</script>

<svelte:head>
  <title>How this compares · Bookmarkable</title>
  <meta
    name="description"
    content="Compare Bookmarkable with other read-later, bookmark, and web preservation tools.">
</svelte:head>

<h1>How this compares</h1>
<p class="information-intro">
  Bookmarkable brings a reading queue and a searchable bookmark library together. It lets you switch
  between the publisher layout and a clean reader, revisit earlier captures, and see what changed
  when an article was updated.
</p>

<section class="comparison-list" aria-label="Other reading and bookmark tools">
  {#each comparisons as product (product.name)}
    <section class="utility-row comparison-row">
      <h2>{product.name}</h2>
      <p>{product.description}</p>
      <a
        href={product.source}
        target="_blank"
        rel="noreferrer"
        aria-label={`Read about ${product.name}`}
        >Product details <span aria-hidden="true">↗</span></a
      >
    </section>
  {/each}
</section>
