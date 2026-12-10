<script lang="ts">
let { name, size = 20 }: {
  name:
    | "bookmark"
    | "bookmark-plus"
    | "star"
    | "star-filled"
    | "search"
    | "rss"
    | "plus"
    | "close"
    | "trash"
    | "sidebar"
    | "keyboard"
    | "arrow-left"
    | "arrow-right"
    | "arrow-up"
    | "chevron-down"
    | "external"
    | "download"
    | "upload"
    | "phone"
    | "check"
    | "select"
    | "clock"
    | "book"
    | "link"
    | "palette"
    | "account"
    | "invite"
    | "menu"
    | "tag"
    | "health"
    | "info"
    | "compare"
    | "discussion"
    | "quote"
    | "note"
    | "more";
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
  {:else if name === "bookmark-plus"}
    <path d="M6 5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16l-6-4-6 4zM12 7v6m-3-3h6" />
  {:else if name === "star" || name === "star-filled"}
    <path fill={name === "star-filled" ? "currentColor" : "none"}
      d="m12 2.8 2.8 5.8 6.4.9-4.6 4.5 1.1 6.4L12 17.4l-5.7 3 1.1-6.4L2.8 9.5l6.4-.9z" />
  {:else if name === "search"}
    <circle cx="10.7" cy="10.7" r="6" /><path d="m15 15 4.5 4.5" />
  {:else if name === "rss"}
    <circle cx="6" cy="18" r="1.5" /><path d="M4.5 11a8.5 8.5 0 0 1 8.5 8.5M4.5 5A14.5 14.5 0 0 1 19 19.5" />
  {:else if name === "plus"}
    <path d="M12 5v14M5 12h14" />
  {:else if name === "trash"}
    <path d="M4 6h16M9 6V3h6v3m3 0-1 14H7L6 6m4 4v6m4-6v6" />
  {:else if name === "sidebar"}
    <rect x="3" y="5" width="18" height="14" rx="2" /><path d="M9 5v14" />
  {:else if name === "keyboard"}
    <rect x="2.5" y="5.75" width="19" height="12.5" rx="2" />
    <path d="M6.5 10h.01m3.65 0h.01m3.65 0h.01m3.65 0h.01M6.5 14h.01m3.65 0h3.66m3.66 0h.01" />
  {:else if name === "close"}
    <path d="m6 6 12 12M18 6 6 18" />
  {:else if name === "arrow-left"}
    <path d="m11 6-6 6 6 6M5 12h14" />
  {:else if name === "arrow-right"}
    <path d="m13 6 6 6-6 6M5 12h14" />
  {:else if name === "arrow-up"}
    <path d="m6 11 6-6 6 6m-6-6v14" />
  {:else if name === "chevron-down"}
    <path d="m6 9 6 6 6-6" />
  {:else if name === "phone"}
    <rect x="6" y="2.75" width="12" height="18.5" rx="2" /><path d="M11 17.5h2" />
  {:else if name === "upload"}
    <path d="M12 15V3m-4 4 4-4 4 4M4 16v4h16v-4" />
  {:else if name === "download"}
    <path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4" />
  {:else if name === "external"}
    <path d="M13 5h6v6m0-6-9 9m7-1v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h5" />
  {:else if name === "check"}
    <path d="m5 12 4 4L19 6" />
  {:else if name === "select"}
    <rect x="4" y="4" width="16" height="16" rx="3" /><path d="m8 12 2.5 2.5L16 9" />
  {:else if name === "clock"}
    <circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 1.8" />
  {:else if name === "book"}
    <path d="M12 6c-3-2-5-2-9-2v14c4 0 6 0 9 2 3-2 5-2 9-2V4c-4 0-6 0-9 2zm0 0v14" />
  {:else if name === "info"}
    <circle cx="12" cy="12" r="8.5"/><path d="M12 11v5m0-8h.01" />
  {:else if name === "compare"}
    <path d="M4 7h16m-3-3 3 3-3 3M20 17H4m3-3-3 3 3 3" />
  {:else if name === "quote"}
    <path d="M10 8H6a2 2 0 0 0-2 2v5h5v-3H6m14-4h-4a2 2 0 0 0-2 2v5h5v-3h-3" />
  {:else if name === "discussion"}
    <path d="M7 17l-3 3V7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3zm1-8h8m-8 4h5" />
  {:else if name === "note"}
    <path d="M5 4h14v11l-5 5H5zM14 20v-5h5M8 8h8m-8 4h6" />
  {:else if name === "tag"}
    <path d="M3 4h8l10 10-7 7L3 11zM7 8h.01" />
  {:else if name === "health"}
    <path d="M3 12h4l2.5-6 4 12 2.5-6H21" />
  {:else if name === "more"}
    <circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" />
  {:else if name === "palette"}
    <path d="M12 3a9 9 0 0 0 0 18h1.5a1.6 1.6 0 0 0 1.2-2.7l-.3-.4a1.4 1.4 0 0 1 1.1-2.3H18a3 3 0 0 0 3-3V12a9 9 0 0 0-9-9Z" />
    <path d="M7.5 12h.01M9 8h.01M13 7.3h.01M17 10h.01" stroke-width="2.3" />
  {:else if name === "account"}
    <circle cx="12" cy="8" r="3.3" /><path d="M5 20v-2a7 7 0 0 1 14 0v2" />
  {:else if name === "invite"}
    <rect x="3" y="6" width="18" height="12" rx="2" /><path d="m4 8 8 5 8-5" />
  {:else if name === "menu"}
    <path d="M4 6h16M4 12h16M4 18h16" />
  {:else if name === "link"}
    <path d="M10 13a4 4 0 0 0 6 .3l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5m.2 4.9a4 4 0 0 0-6-.3l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5" />
  {/if}
</svg>
