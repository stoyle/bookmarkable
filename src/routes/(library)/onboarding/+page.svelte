<script lang="ts">
import { fromAction } from "svelte/attachments";
import { enhance } from "$app/forms";
import { tick } from "svelte";
import Icon from "#lib/Icon.svelte";
import { onboardingReturn, onboardingReturnKey, tourPath, tourSteps } from "#lib/onboarding.ts";
import type { PageProps } from "./$types";

let { data }: PageProps = $props();
const headings = {
  welcome: "Welcome to Bookmarkable",
  save: "Save something for later",
  read: "Read and highlight",
  feeds: "Follow sites in Feeds",
  find: "Find it in your library",
};
let stepIndex = $derived(tourSteps.indexOf(data.step));
let sampleBookmark = $state<"unsaved" | "queue" | "library">("unsaved");
let feedRead = $state(false);
let feedReadButton = $state<HTMLButtonElement>();
let feedBookmark = $state<"queue" | "library">();
let sampleLayout = $state<"reader" | "original">("reader");
let highlighted = $state(false);
let sampleNoteOpen = $state(false);
let query = $state("");
let closing = $state(false);
const samples = [
  {
    title: "A quiet walk by the fjord",
    tag: "outdoors",
    excerpt: "The trail follows the shoreline before climbing through the birches.",
  },
  {
    title: "A better cup of coffee",
    tag: "food",
    excerpt: "The biggest difference comes from grinding the beans just before brewing.",
  },
  {
    title: "How old maps tell a story",
    tag: "history",
    excerpt: "The details cartographers leave out can be as revealing as the features they draw.",
  },
];
async function saveFeedSample(destination: "queue" | "library") {
  feedBookmark = destination;
  await tick();
  feedReadButton?.focus();
}

let matches = $derived(
  samples.filter((sample) =>
    `${sample.title} ${sample.excerpt}`.toLowerCase().includes(query.trim().toLowerCase()),
  ),
);
</script>

<svelte:head>
  <title>Bookmarkable tour · {headings[data.step]}</title>
</svelte:head>

<main class="library">
  <div class="tour">
    <header class="tour-progress">
      <span>Step {stepIndex + 1} of {tourSteps.length}</span>
      <progress aria-label="Tour progress" max={tourSteps.length} value={stepIndex + 1}></progress>
    </header>

    <section class="tour-content" aria-labelledby="tour-title">
      <div class="tour-copy">
        <h1 id="tour-title">{headings[data.step]}</h1>
        {#if data.step === "welcome"}
          <p>
            Save links for later, follow sites in Feeds, and keep articles you want to revisit in
            Library.
          </p>
          <aside class="tour-notice" aria-labelledby="tour-safety">
            <Icon name="info" size={19} />
            <div>
              <h2 id="tour-safety">Save public links and everyday notes</h2>
              <p>
                Keep confidential documents, sensitive personal information, passwords, and links
                with private access tokens out of Bookmarkable.
              </p>
              <p>
                This is a best-effort service. Pages can fail to save and the service may be
                unavailable. Keep your own copy of anything you rely on.
              </p>
            </div>
          </aside>
        {:else if data.step === "save"}
          <p>
            Use <strong>Save link</strong> to paste a URL, the browser bookmarklet to save the page
            you’re on, or the iPhone Shortcut to save from the share sheet.
          </p>
          <p>
            Links you save go to <strong>Read later</strong>. Mark an article read to clear it from
            the queue and keep it in <strong>Library</strong>. You can mark it unread to put it
            back.
          </p>
        {:else if data.step === "read"}
          <p>
            Use the reader menu to switch between <strong>Reader view</strong> and
            <strong>Original layout</strong> when available. <strong>Private</strong> shows text
            without publisher assets, <strong>Proxied</strong> loads supported assets through
            Bookmarkable, and <strong>Direct</strong> loads them from the publisher.
          </p>
          <p>
            Bookmarks open as live text by default. Enable automatic private copies in
            <a href="/account#private-copies">Account</a> for faster reading. In
            <strong>Private</strong> mode, select text and choose
            <strong>Highlight selection</strong> to keep a passage. Choose
            <strong>Save private copy</strong> when you want to keep the full article.
          </p>
        {:else if data.step === "feeds"}
          <p>
            Follow RSS and Atom feeds or bring your subscriptions over from an OPML file on the
            <strong>Import</strong> page. Use <strong>Unread</strong> or
            <strong>New today</strong> to catch up.
          </p>
          <p>
            Opening an item shows the feed text and marks it read. Choose
            <strong>Load full article</strong> or press <kbd>F</kbd> to fetch the publisher’s
            article. Choose <strong>Save to Read later</strong> to queue the linked article, or
            <strong>Add to Library</strong> to keep it there. Both save a bookmark to the
            publisher’s article.
          </p>
        {:else}
          <p>
            Search titles, URLs, notes, and saved article text. Filter by tag, save a search you use
            often, or reopen a highlight from the article’s <strong>Passages</strong> menu.
          </p>
          <p>
            From Library, press <kbd>⌘K</kbd> or <kbd>Ctrl+K</kbd> to jump to a page or search the
            library. In an article, use the left and right arrow keys to move between items. Press
            <kbd>T</kbd> to tag a saved article.
          </p>
          <p>
            Use <strong>Export library</strong> to download your bookmarks and passages or export
            feed subscriptions as OPML.
          </p>
        {/if}
      </div>

      <div class="tour-demo" role="group" aria-label="Tour example">
        {#if data.step === "welcome"}
          <div class="demo-library">
            <div class="demo-row">
              <strong><Icon name="clock" size={17} /> Read later</strong>
              <small>Your queue of links to read.</small>
            </div>
            <div class="demo-row">
              <strong><Icon name="rss" size={17} /> Feeds</strong>
              <small>New stories from sites you follow.</small>
            </div>
            <div class="demo-row">
              <strong><Icon name="book" size={17} /> Library</strong>
              <small>All your saved bookmarks, including links you’ve read.</small>
            </div>
          </div>
        {:else if data.step === "save"}
          <div class="demo-toolbar">
            <Icon name={sampleBookmark === "library" ? "book" : "clock"} size={17} />
            <strong>{sampleBookmark === "library" ? "Library" : "Read later"}</strong>
            {#if sampleBookmark !== "library"}
              <span class="unread-badge">{sampleBookmark === "queue" ? "1" : "0"}</span>
            {/if}
          </div>
          <div class="demo-library">
            <div class="demo-row">
              <strong>{samples[0].title}</strong>
              <button
                type="button"
                class="button quiet"
                onclick={() => (sampleBookmark = sampleBookmark === "queue" ? "library" : "queue")}>
                <Icon
                  name={sampleBookmark === "unsaved"
                    ? "plus"
                    : sampleBookmark === "queue"
                      ? "check"
                      : "unread"}
                  size={15} />
                {sampleBookmark === "unsaved"
                  ? "Save sample link"
                  : sampleBookmark === "queue"
                    ? "Mark read"
                    : "Mark unread"}
              </button>
            </div>
            <p class="demo-status" role="status">
              {sampleBookmark === "queue"
                ? "In Read later"
                : sampleBookmark === "library"
                  ? "Saved in Library"
                  : ""}
            </p>
          </div>
        {:else if data.step === "read"}
          <div class="demo-toolbar">
            <div class="demo-toggle" role="group" aria-label="Sample article layout">
              <button
                type="button"
                class="button quiet"
                aria-pressed={sampleLayout === "reader"}
                onclick={() => (sampleLayout = "reader")}>
                Reader view
              </button>
              <button
                type="button"
                class="button quiet"
                aria-pressed={sampleLayout === "original"}
                onclick={() => (sampleLayout = "original")}>
                Original layout
              </button>
            </div>
          </div>
          <article class={["demo-article", { publisher: sampleLayout === "original" }]}>
            {#if sampleLayout === "original"}
              <span>The Weekend Journal</span>
            {/if}
            <h2>{samples[0].title}</h2>
            <p>
              {#if highlighted && sampleLayout === "reader"}
                <button
                  type="button"
                  class="demo-highlight"
                  aria-expanded={sampleNoteOpen}
                  aria-controls="demo-passage-note"
                  onclick={() => (sampleNoteOpen = !sampleNoteOpen)}>
                  {samples[0].excerpt}
                </button>
              {:else}
                {samples[0].excerpt}
              {/if}
            </p>
            {#if sampleLayout === "reader"}
              {#if highlighted}
                <p class="demo-note" id="demo-passage-note" hidden={!sampleNoteOpen}>
                  Sample note: Take this trail next weekend.
                </p>
              {/if}
              <button
                type="button"
                class="button quiet"
                aria-pressed={highlighted}
                onclick={() => {
                  highlighted = !highlighted;
                  sampleNoteOpen = false;
                }}>
                <Icon name="quote" size={16} />
                {highlighted ? "Clear highlight" : "Highlight selection"}
              </button>
            {/if}
          </article>
        {:else if data.step === "feeds"}
          <div class="demo-toolbar"><Icon name="rss" size={17} /> <strong>Feeds</strong></div>
          <div class="demo-library">
            <div class="demo-row">
              <small>The Weekend Journal · {feedRead ? "Read" : "Unread"}</small>
              <strong>{samples[2].title}</strong>
              {#if feedRead}
                <p>{samples[2].excerpt}</p>
              {/if}
              <div class="demo-toggle">
                <button
                  type="button"
                  class="button quiet"
                  bind:this={feedReadButton}
                  onclick={() => (feedRead = !feedRead)}>
                  {feedRead ? "Mark unread" : "Read sample"}
                </button>
                {#if !feedBookmark}
                  <button
                    type="button"
                    class="button quiet"
                    onclick={() => saveFeedSample("queue")}>
                    Save to Read later
                  </button>
                  <button
                    type="button"
                    class="button quiet"
                    onclick={() => saveFeedSample("library")}>
                    Add to Library
                  </button>
                {/if}
              </div>
              <p class="demo-status" role="status">
                {feedBookmark === "queue"
                  ? "Saved to Read later"
                  : feedBookmark === "library"
                    ? "Saved in Library"
                    : ""}
              </p>
            </div>
          </div>
        {:else}
          <div class="demo-toolbar">
            <div class="input-group">
              <Icon name="search" size={17} />
              <input
                type="search"
                aria-label="Search sample bookmarks"
                placeholder="Try searching for birches"
                bind:value={query}>
            </div>
          </div>
          <div class="demo-library" aria-live="polite">
            {#each matches as sample (sample.title)}
              <div class="demo-row">
                <strong>{sample.title}</strong>
                <small>{sample.tag}</small>
              </div>
            {:else}
              <p>No sample bookmarks match.</p>
            {/each}
          </div>
        {/if}
      </div>
    </section>

    <footer class="tour-actions">
      {#if stepIndex > 0}
        <a class="button quiet" href={tourPath(tourSteps[stepIndex - 1], data.replay)}
          ><Icon name="arrow-left" size={15} /> Back</a
        >
      {/if}
      <form
        method="POST"
        {@attach fromAction(enhance, () => () => {
          closing = true;
          return async ({ result, update }) => {
            try {
              let target = null;
              if (result.type === "redirect" && !data.replay) {
                try {
                  target = onboardingReturn(
                    sessionStorage.getItem(onboardingReturnKey),
                    location.origin,
                  );
                  sessionStorage.removeItem(onboardingReturnKey);
                } catch {
                  // Use the normal tour redirect when storage is unavailable.
                }
              }
              if (target) location.replace(target);
              else await update();
            } finally {
              closing = false;
            }
          };
        })}>
        {#if stepIndex === tourSteps.length - 1}
          <button type="submit" class="button primary" disabled={closing}>
            Finish tour <Icon name="check" size={16} />
          </button>
        {:else}
          <button type="submit" class="button quiet" disabled={closing}>
            {data.replay ? "Close tour" : "Skip tour"}
          </button>
        {/if}
      </form>
      {#if stepIndex < tourSteps.length - 1}
        <a class="button primary" href={tourPath(tourSteps[stepIndex + 1], data.replay)}>
          {stepIndex === 0 ? "Start tour" : "Next"} <Icon name="arrow-right" size={16} />
        </a>
      {/if}
    </footer>
  </div>
</main>

<style>
.tour {
  max-width: 780px;
}
.tour-progress {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-block-end: 24px;
  color: var(--muted);
  font-size: 13px;
}
progress {
  width: 96px;
  height: 6px;
  accent-color: var(--green);
}
.tour-content {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  gap: clamp(14px, 3vw, 32px);
  align-items: start;
}
.tour-copy h1 {
  font-size: clamp(34px, 5vw, 52px);
}
.tour-copy p {
  line-height: 1.6;
}
.tour-notice {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
}
.tour-notice > :global(svg) {
  flex: none;
  color: var(--green);
}
.tour-notice h2 {
  margin: 0;
  font-size: 15px;
}
.tour-notice p {
  margin: 6px 0 0;
  font-size: 14px;
}
.tour-demo {
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
}
.demo-toolbar,
.demo-toggle {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
}
.demo-toolbar {
  padding: 10px;
  border-bottom: 1px solid var(--line);
  background: var(--sidebar);
}
.demo-toggle button[aria-pressed="true"] {
  background: var(--nav-active);
  border-color: var(--green);
}
.demo-library,
.demo-article {
  padding: 12px;
}
.demo-row {
  display: grid;
  justify-items: start;
  gap: 4px;
  padding: 9px 0;
}
.demo-row + .demo-row {
  border-top: 1px solid var(--line);
}
.demo-row strong {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.demo-row p {
  margin: 0;
}
.demo-row small,
.demo-status {
  color: var(--muted);
}
.demo-status {
  margin: 0;
  font-size: 13px;
}
.demo-article h2 {
  margin: 0;
  font: 400 28px / 1.12 var(--serif);
}
.demo-article p {
  line-height: 1.5;
}
.demo-highlight {
  border: 0;
  border-radius: 3px;
  padding: 2px 4px;
  color: #2d2315;
  background: #ffe391;
  font: inherit;
  text-align: start;
  cursor: pointer;
}
.demo-note {
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 6px;
  font-size: 14px;
}
.demo-article.publisher {
  background: var(--accent);
}
.publisher > span {
  display: block;
  margin-block-end: 8px;
  color: var(--green);
  font-size: 13px;
}
.publisher h2 {
  font-family: inherit;
  font-weight: 700;
}
.tour-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-block-start: 24px;
}
.tour-actions form {
  margin-inline-start: auto;
}
@media (max-width: 760px) {
  .tour-content {
    grid-template-columns: minmax(0, 1fr);
  }
  .button {
    min-height: 44px;
  }
}
</style>
