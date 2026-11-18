<script lang="ts">
let { name, size = 20 }: {
  name:
    | "bookmark"
    | "search"
    | "plus"
    | "close"
    | "arrow-left"
    | "arrow-right"
    | "external"
    | "check"
    | "clock"
    | "book"
    | "link"
    | "moon";
  size?: number;
} = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.65"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  {#if name === "bookmark"}
    <path d="M6 5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16l-6-4-6 4z" />
  {:else if name === "search"}
    <circle cx="10.7" cy="10.7" r="6" /><path d="m15 15 4.5 4.5" />
  {:else if name === "plus"}
    <path d="M12 5v14M5 12h14" />
  {:else if name === "close"}
    <path d="m6 6 12 12M18 6 6 18" />
  {:else if name === "arrow-left"}
    <path d="m11 6-6 6 6 6M5 12h14" />
  {:else if name === "arrow-right"}
    <path d="m13 6 6 6-6 6M5 12h14" />
  {:else if name === "external"}
    <path d="M13 5h6v6m0-6-9 9m7-1v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h5" />
  {:else if name === "check"}
    <path d="m5 12 4 4L19 6" />
  {:else if name === "clock"}
    <circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 1.8" />
  {:else if name === "book"}
    <path d="M12 6c-3-2-5-2-9-2v14c4 0 6 0 9 2 3-2 5-2 9-2V4c-4 0-6 0-9 2zm0 0v14" />
  {:else if name === "moon"}
    <path d="M20.9 13.2A9 9 0 0 1 10.8 3.1a9 9 0 1 0 10.1 10.1Z" />
  {:else if name === "link"}
    <path d="M10 13a4 4 0 0 0 6 .3l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5m.2 4.9a4 4 0 0 0-6-.3l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5" />
  {/if}
</svg>
