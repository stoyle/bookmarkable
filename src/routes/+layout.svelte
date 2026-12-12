<script lang="ts">
import { navigating, page, updated } from "$app/state";
import CommandPalette from "#lib/CommandPalette.svelte";
import { afterNavigate, invalidate } from "$app/navigation";
import { onMount } from "svelte";
import { brandFavicon } from "#lib/brand-mark.ts";
import { backgroundInvalidation } from "#lib/background-invalidation.ts";
import { setFeedRefresh } from "#lib/feed-refresh-context.ts";
import sansFont from "../lib/fonts/instrument-sans-latin-wght-normal.woff2?url";
import serifFont from "../lib/fonts/instrument-serif-latin-400-normal.woff2?url";
import {
  applyTheme,
  deviceAppearance,
  deviceTheme,
  readTheme,
  themeKey,
} from "#lib/theme.ts";
import "./app.css";

let { children, data } = $props();
let signedIn = $derived(data.signedIn);
let checkingFeeds = $state(false);
let requestFeedCheck = () => {};
const feedDateOptions = { dateStyle: "medium", timeStyle: "short" } as const;
let feedCheckDate = $state<Intl.DateTimeFormat>();
setFeedRefresh({
  get checking() {
    return checkingFeeds;
  },
  formatDate(date) {
    return feedCheckDate?.format(date) ?? "…";
  },
  requestCheck() {
    requestFeedCheck();
  },
});
const background = backgroundInvalidation(
  () => Boolean(navigating.to) || document.hidden,
  (resources) => void invalidate((url) => resources.has(url.href), true),
);

afterNavigate(({ type }) => {
  // Reload the destination after SvelteKit has committed its history entry.
  if (type !== "enter" && updated.current) location.reload();
});

$effect(() => {
  if (!signedIn) background.clear();
  else if (!navigating.to) background.flush();
});

onMount(() => {
  feedCheckDate = new Intl.DateTimeFormat(undefined, feedDateOptions);
  const root = document.documentElement;
  const favicon = document.createElement("link");
  favicon.rel = "icon";
  favicon.type = "image/svg+xml";
  favicon.sizes.add("any");
  function syncFavicon() {
    const palette = getComputedStyle(root);
    favicon.href = brandFavicon(
      palette.getPropertyValue("--green"),
      palette.getPropertyValue("--primary-ink"),
      palette.getPropertyValue("--brand-ribbon"),
    );
  }
  syncFavicon();
  document.head.append(favicon);
  const themeObserver = new MutationObserver(syncFavicon);
  themeObserver.observe(root, { attributeFilter: ["data-theme"] });

  function syncTheme(event: StorageEvent) {
    if (
      event.storageArea === localStorage &&
      (event.key === themeKey || event.key === null)
    ) {
      applyTheme(root, readTheme(event.newValue));
    }
  }
  const appearance = window.matchMedia(deviceAppearance);
  function syncDeviceTheme() {
    if (root.dataset.themePreference === deviceTheme) {
      applyTheme(root, deviceTheme);
    }
  }
  appearance.addEventListener("change", syncDeviceTheme);
  syncDeviceTheme();
  window.addEventListener("storage", syncTheme);
  return () => {
    window.removeEventListener("storage", syncTheme);
    appearance.removeEventListener("change", syncDeviceTheme);
    themeObserver.disconnect();
    favicon.remove();
  };
});

$effect(() => {
  if (!signedIn) return;
  let stream: EventSource | undefined;
  let revision = "";
  let timer: number | undefined;
  function refresh() {
    if (timer !== undefined) return;
    timer = window.setTimeout(() => {
      timer = undefined;
      background.request(
        "app:library",
        "app:reader",
        "app:capture-queue",
        "app:health",
        "app:tags",
        "app:unread",
      );
    }, 75);
  }

  function syncStream() {
    if (document.hidden) {
      stream?.close();
      stream = undefined;
      // Keep the pending refresh. The next connection already skips this revision.
    } else if (!stream) {
      stream = new EventSource(
        revision
          ? `/updates?since=${encodeURIComponent(revision)}`
          : "/updates",
      );
      stream.onmessage = (event) => {
        revision = event.lastEventId;
        refresh();
      };
    }
  }
  function resume() {
    syncStream();
    if (!document.hidden) background.flush();
  }
  syncStream();
  window.addEventListener("pageshow", resume);
  document.addEventListener("visibilitychange", resume);
  return () => {
    stream?.close();
    window.clearTimeout(timer);
    window.removeEventListener("pageshow", resume);
    document.removeEventListener("visibilitychange", resume);
  };
});

$effect(() => {
  if (!signedIn) return;
  let timer: number | undefined;
  let pending: AbortController | undefined;
  let checkRequested = false;

  async function refreshFeeds() {
    window.clearTimeout(timer);
    if (document.hidden || pending) return;
    checkRequested = false;
    const controller = pending = new AbortController();
    const indicator = window.setTimeout(() => {
      if (pending === controller) checkingFeeds = true;
    }, 200);
    let more = false;
    let subscribed = true;
    try {
      const response = await fetch("/feeds/refresh", {
        method: "POST",
        signal: controller.signal,
      });
      if (response.ok) {
        const result = await response.json();
        subscribed = result.subscribed;
        if (result.checked) background.request("app:feeds");
        more = result.more;
      }
    } catch {
      // Retry on the next scheduled poll.
    } finally {
      window.clearTimeout(indicator);
      if (pending === controller) {
        pending = undefined;
        const schedule = (subscribed || checkRequested) && !document.hidden &&
          !controller.signal.aborted;
        if (!more || !schedule) checkingFeeds = false;
        if (schedule) {
          timer = window.setTimeout(
            refreshFeeds,
            checkRequested ? 0 : more ? 1500 : 120_000,
          );
        }
      }
    }
  }

  function resumeFeeds() {
    if (document.hidden) stopFeeds();
    else void refreshFeeds();
  }

  function stopFeeds() {
    window.clearTimeout(timer);
    pending?.abort();
    pending = undefined;
    checkingFeeds = false;
  }

  function restoreFeeds(event: PageTransitionEvent) {
    if (event.persisted) background.request("app:feeds");
    resumeFeeds();
  }

  requestFeedCheck = () => {
    checkRequested = true;
    void refreshFeeds();
  };
  void refreshFeeds();
  document.addEventListener("visibilitychange", resumeFeeds);
  window.addEventListener("pageshow", restoreFeeds);
  window.addEventListener("pagehide", stopFeeds);
  return () => {
    requestFeedCheck = () => {};
    stopFeeds();
    document.removeEventListener("visibilitychange", resumeFeeds);
    window.removeEventListener("pageshow", restoreFeeds);
    window.removeEventListener("pagehide", stopFeeds);
  };
});
</script>

<svelte:head>
  <link rel="preload" href={sansFont} as="font" type="font/woff2"
    crossorigin="anonymous">
  <link rel="preload" href={serifFont} as="font" type="font/woff2"
    crossorigin="anonymous">
</svelte:head>

{@render children()}
{#if data.signedIn && page.url.pathname !== "/onboarding"}
  <CommandPalette admin={data.isAdmin} />
{/if}
