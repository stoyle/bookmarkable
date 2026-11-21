<script lang="ts">
import { page } from "$app/state";
import Icon from "#lib/Icon.svelte";

const missing = {
  page: {
    title: "Page not found",
    text: "This address doesn’t point to a page in Bookmarkable.",
  },
  bookmark: {
    title: "Bookmark not found",
    text:
      "This bookmark may have been deleted. You can look for it in your library.",
  },
  version: {
    title: "Version not found",
    text:
      "This saved version is unavailable. You can reopen the bookmark from your library.",
  },
};

let message = $derived(
  page.status === 404
    ? page.route.id === "/read/[id]"
      ? page.error?.message === "Version not found"
        ? missing.version
        : missing.bookmark
      : missing.page
    : {
      title: "Something went wrong",
      text:
        "Bookmarkable couldn’t open this page. You can return to your library and try again.",
    },
);
</script>

<svelte:head>
  <title>{message.title} · Bookmarkable</title>
</svelte:head>

<div class="error-shell">
  <header>
    <a class="brand" href="/">
      <span class="brand-icon"><Icon name="bookmark" size={18} /></span>
      <span>Bookmarkable</span>
    </a>
  </header>
  <main class="error-card" aria-labelledby="error-title">
    <h1 id="error-title">{message.title}</h1>
    <p>{message.text}</p>
    <a class="button primary" href="/?view=library">
      <Icon name="arrow-left" size={16} /> Back to library
    </a>
  </main>
</div>

<style>
.error-shell {
  width: min(100%, 1480px);
  min-height: 100svh;
  margin-inline: auto;
  padding: 23px clamp(20px, 5vw, 70px) 44px;
}
.error-shell .brand {
  width: fit-content;
}
.error-card {
  width: min(100%, 540px);
  margin: clamp(64px, 16vh, 150px) auto 0;
  border-top: 1px solid var(--line);
  padding-top: 26px;
}
.error-card h1 {
  margin: 0;
  color: var(--ink);
  font: 400 clamp(46px, 8vw, 76px) / .99 var(--serif);
  letter-spacing: -.025em;
}
.error-card p {
  max-width: 36ch;
  margin: 12px 0 24px;
  color: var(--muted);
  line-height: 1.6;
}
.error-card .button {
  min-height: 36px;
  padding-inline: 11px 13px;
  border-radius: 5px;
}
</style>
