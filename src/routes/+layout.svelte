<script lang="ts">
import { invalidate } from "$app/navigation";
import { onMount } from "svelte";
import { readTheme, themeKey } from "#lib/theme.ts";
import "./app.css";

let { children, data } = $props();

onMount(() => {
  function syncTheme(event: StorageEvent) {
    if (
      event.storageArea === localStorage &&
      (event.key === themeKey || event.key === null)
    ) {
      document.documentElement.dataset.theme = readTheme(event.newValue);
    }
  }
  window.addEventListener("storage", syncTheme);
  return () => window.removeEventListener("storage", syncTheme);
});

$effect(() => {
  if (!data.signedIn) return;
  let stream: EventSource | undefined;
  let timer: number | undefined;
  function refresh() {
    if (timer !== undefined || document.hidden) return;
    timer = window.setTimeout(() => {
      timer = undefined;
      void invalidate((url) =>
        url.protocol === "app:" &&
        (url.pathname === "library" || url.pathname === "reader" ||
          url.pathname === "capture-queue" || url.pathname === "health" ||
          url.pathname === "tags" || url.pathname === "unread")
      );
    }, 75);
  }

  function syncStream() {
    if (document.hidden) {
      stream?.close();
      stream = undefined;
      window.clearTimeout(timer);
      timer = undefined;
    } else if (!stream) {
      stream = new EventSource("/updates");
      stream.onopen = refresh;
      stream.onmessage = refresh;
    }
  }
  function resume() {
    syncStream();
    refresh();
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
</script>

{@render children()}
