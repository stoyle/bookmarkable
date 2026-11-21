<script lang="ts">
import { enhance } from "$app/forms";
import Icon from "#lib/Icon.svelte";
import {
  onboardingReturn,
  onboardingReturnKey,
  tourPath,
  tourSteps,
} from "#lib/onboarding.ts";
import type { PageProps } from "./$types";

let { data }: PageProps = $props();
const headings = {
  welcome: "Welcome to Bookmarkable",
  save: "Save it now. Read it when you have time.",
  read: "Read it your way",
  find: "Find the good parts again",
};
let stepIndex = $derived(tourSteps.indexOf(data.step));
let sampleSaved = $state(false);
let sampleLayout = $state<"reader" | "original">("reader");
let highlighted = $state(false);
let query = $state("");
let closing = $state(false);
const samples = [
  {
    title: "A quiet walk by the fjord",
    tag: "outdoors",
    excerpt:
      "The trail follows the shoreline before climbing through the birches.",
  },
  {
    title: "A better cup of coffee",
    tag: "food",
    excerpt:
      "The biggest difference comes from grinding the beans just before brewing.",
  },
  {
    title: "How old maps tell a story",
    tag: "history",
    excerpt:
      "The details cartographers leave out can be as revealing as the features they draw.",
  },
];
let matches = $derived(
  samples.filter((sample) =>
    `${sample.title} ${sample.excerpt}`.toLowerCase().includes(
      query.trim().toLowerCase(),
    )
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
      <progress aria-label="Tour progress" max={tourSteps.length}
        value={stepIndex + 1}></progress>
    </header>

    <section class="tour-content" aria-labelledby="tour-title">
      <div class="tour-copy">
        <h1 id="tour-title">{headings[data.step]}</h1>
        {#if data.step === "welcome"}
          <p>Bring the links you want to revisit into one place. Bookmarkable keeps a reading queue, saves readable copies when it can, and helps you find a passage long after you’ve closed the tab.</p>
          <aside class="tour-notice" aria-labelledby="tour-safety">
            <Icon name="info" size={19} />
            <div>
              <h2 id="tour-safety">Save public links and everyday notes</h2>
              <p>Keep confidential documents, sensitive personal information, passwords, and links with private access tokens out of Bookmarkable.</p>
              <p>This is a best-effort service. Pages can fail to save and the service may be unavailable. Keep your own copy of anything you rely on.</p>
            </div>
          </aside>
        {:else if data.step === "save"}
          <p>Use <strong>Save link</strong> to paste a URL, the browser bookmarklet to save the page you’re on, or the iPhone Shortcut to save from the share sheet.</p>
          <p>New links go to <strong>Read later</strong>. Add a tag if you like. Once you mark an article read, it leaves the queue and stays in your library.</p>
        {:else if data.step === "read"}
          <p>Choose a clean <strong>Reader view</strong> or open the saved <strong>Original layout</strong> when it’s available. Bookmarkable remembers where you stopped. You can highlight passages in Reader view and add your own notes.</p>
          <p><strong>Proxied</strong> loads supported publisher assets through Bookmarkable. Use <strong>Private</strong> for saved text or <strong>Direct</strong> to load assets from their source.</p>
        {:else}
          <p>Search titles, URLs, notes, and saved article text. Filter by tag, save a search you use often, or reopen a passage from the article’s <strong>Passages</strong> menu.</p>
          <p>Download individual articles for offline reading, or use <strong>Export library</strong> to keep a copy of your bookmarks and passages.</p>
        {/if}
      </div>

      <div class="tour-demo">
        {#if data.step === "welcome"}
          <div class="demo-toolbar"><Icon name="bookmark" size={19} /> <strong>Your library</strong></div>
          <div class="demo-library">
            {#each samples.slice(0, 2) as sample (sample.title)}
              <div class="demo-row">
                <strong>{sample.title}</strong>
                <small>{sample.tag}</small>
              </div>
            {/each}
          </div>
        {:else if data.step === "save"}
          <div class="demo-toolbar"><Icon name="clock" size={17} /> <strong>Read later</strong>
            <span class="unread-badge">{sampleSaved ? "1" : "0"}</span>
          </div>
          <div class="demo-library">
            <div class="demo-row">
              <strong>{samples[0].title}</strong>
              <small>Sample bookmark</small>
              <button type="button" class="button quiet" onclick={() => sampleSaved = !sampleSaved}>
                <Icon name={sampleSaved ? "check" : "plus"} size={15} />
                {sampleSaved ? "Remove sample" : "Try saving a link"}
              </button>
            </div>
            <p class="demo-status" role="status">{sampleSaved ? "Added to Read later in this demo." : ""}</p>
          </div>
        {:else if data.step === "read"}
          <div class="demo-toolbar">
            <div class="demo-toggle" role="group" aria-label="Sample article layout">
              <button type="button" class="button quiet" aria-pressed={sampleLayout === "reader"} onclick={() => sampleLayout = "reader"}>Reader view</button>
              <button type="button" class="button quiet" aria-pressed={sampleLayout === "original"} onclick={() => sampleLayout = "original"}>Original layout</button>
            </div>
          </div>
          <article class="demo-article" class:publisher={sampleLayout === "original"}>
            {#if sampleLayout === "original"}<span>The Weekend Journal</span>{/if}
            <h2>{samples[0].title}</h2>
            <p>
              {#if highlighted && sampleLayout === "reader"}<mark>{samples[0].excerpt}</mark>
              {:else}{samples[0].excerpt}{/if}
            </p>
            {#if sampleLayout === "reader"}
              <button type="button" class="button quiet" aria-pressed={highlighted} onclick={() => highlighted = !highlighted}>
                <Icon name="quote" size={16} /> {highlighted ? "Clear highlight" : "Try highlighting"}
              </button>
            {/if}
          </article>
        {:else}
          <div class="demo-toolbar">
            <div class="input-group">
              <Icon name="search" size={17} />
              <input type="search" aria-label="Search sample bookmarks" placeholder="Try searching for birches" bind:value={query}>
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
        <a class="button quiet" href={tourPath(tourSteps[stepIndex - 1], data.replay)}><Icon name="arrow-left" size={15} /> Back</a>
      {/if}
      <form method="POST" use:enhance={() => {
        closing = true;
        return async ({ result, update }) => {
          try {
            let target = null;
            if (result.type === "redirect" && !data.replay) {
              try {
                target = onboardingReturn(sessionStorage.getItem(onboardingReturnKey), location.origin);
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
      }}>
        {#if stepIndex === tourSteps.length - 1}
          <button class="button primary" disabled={closing}>Finish tour <Icon name="check" size={16} /></button>
        {:else}
          <button class="button quiet" disabled={closing}>{data.replay ? "Close tour" : "Skip tour"}</button>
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
  font: 400 28px/1.12 var(--serif);
}
.demo-article p {
  line-height: 1.5;
}
.demo-article mark {
  background: #ffe391;
  color: #2d2315;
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
