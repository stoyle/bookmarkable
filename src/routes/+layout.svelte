<script lang="ts">
import { invalidate } from "$app/navigation";
import { onMount } from "svelte";
import "./app.css";

let { children } = $props();

onMount(() => {
  const stream = new EventSource("/updates");
  let timer: number | undefined;
  function refresh() {
    if (timer !== undefined) return;
    timer = window.setTimeout(() => {
      timer = undefined;
      void invalidate((url) =>
        url.protocol === "app:" &&
        (url.pathname === "library" || url.pathname === "reader" ||
          url.pathname === "capture-queue" || url.pathname === "health" ||
          url.pathname === "tags")
      );
    }, 75);
  }

  stream.onopen = refresh;
  stream.onmessage = refresh;
  window.addEventListener("pageshow", refresh);
  document.addEventListener("visibilitychange", refresh);
  return () => {
    stream.close();
    window.clearTimeout(timer);
    window.removeEventListener("pageshow", refresh);
    document.removeEventListener("visibilitychange", refresh);
  };
});
</script>

{@render children()}
