<script lang="ts">
import { enhance } from "$app/forms";
import { hideBrokenImage } from "./image-error.ts";
import Icon from "./Icon.svelte";
import BookmarkActions from "./BookmarkActions.svelte";
import BookmarkStar from "./BookmarkStar.svelte";

let {
  bookmark,
  compact = false,
  label,
  reader,
  from,
  actionUrl,
  icon,
  folder,
  move,
  editTags,
  drag,
  beforeChange,
}: {
  bookmark: {
    id: string;
    url: string;
    domain: string;
    starred: boolean;
    pinned: boolean;
    has_reader: boolean;
  };
  compact?: boolean;
  label: string;
  reader: string;
  from: string;
  actionUrl: (name: string) => string;
  icon?: string;
  folder?: string;
  move: () => void;
  editTags: (element: HTMLElement) => void;
  drag: (id: string) => void;
  beforeChange: () => (() => void) | undefined;
} = $props();
let busy = $state(false);
const domain = $derived(bookmark.domain.replace(/^www\./, ""));
</script>

<div class={["tile", { pinned: bookmark.pinned, compact }]}>
  <a
    class="bookmark-title"
    data-item-id={bookmark.id}
    href={bookmark.url}
    rel="noreferrer"
    target="_blank"
    title={compact ? `${label} · ${bookmark.url}` : bookmark.url}
    ondragstart={(event) => {
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "copyMove";
      drag(bookmark.id);
    }}
    ondragend={() => drag("")}>
    <span class="site" aria-hidden="true"
      >{domain.charAt(0).toUpperCase()}
      {#if icon}
        {#key icon}
          <img
            src={icon}
            alt=""
            loading="lazy"
            decoding="async"
            width="22"
            height="22"
            referrerpolicy="no-referrer"
            {@attach hideBrokenImage}>
        {/key}
      {/if}
    </span>
    <span class="text"
      ><strong>{label}</strong>{#if !compact}
        <small>{domain}</small>
      {/if}</span
    >
  </a>
  <footer hidden={compact}>
    <form
      method="POST"
      action={actionUrl("pin")}
      {@attach enhance(({ cancel }) => {
        if (busy) return cancel();
        busy = true;
        return async ({ update }) => {
          try {
            await update({ reset: false });
          } finally {
            busy = false;
          }
        };
      })}>
      <input type="hidden" name="id" value={bookmark.id}>
      <button
        type="submit"
        name="pinned"
        value={String(!bookmark.pinned)}
        class="button icon-only"
        disabled={busy}
        aria-pressed={bookmark.pinned}
        aria-label={`Pin: ${label}`}
        title={bookmark.pinned ? "Unpin" : "Pin across collections"}>
        <Icon name={bookmark.pinned ? "pin-filled" : "pin"} size={16} />
      </button>
    </form>
    <button
      type="button"
      class="where"
      title={folder ?? "Unfiled"}
      aria-label={`Move: ${label}`}
      onclick={move}>
      {folder ?? "Unfiled"}
    </button>
    <a
      class="button icon-only"
      href={reader}
      aria-label={`Open reader: ${label}`}
      title={bookmark.has_reader ? "Open private copy" : "Open reader"}
      ><Icon name="book" size={16} /></a
    >
    <BookmarkStar id={bookmark.id} {label} starred={bookmark.starred} action={actionUrl("star")} />
    <BookmarkActions
      id={bookmark.id}
      {label}
      trashed={false}
      action={actionUrl("lifecycle")}
      {from}
      {move}
      {editTags}
      {beforeChange} />
  </footer>
</div>

<style>
.tile {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 12px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  flex: 1;
}
.tile:hover,
.tile:focus-within {
  border-color: var(--control-border);
}
.tile.pinned {
  border-color: var(--green);
  background: color-mix(in srgb, var(--nav-active) 44%, var(--surface));
}
.bookmark-title {
  display: flex;
  align-items: start;
  gap: 11px;
  flex: 1;
  min-width: 0;
  text-decoration: none;
  padding: 14px 13px 9px;
  color: var(--ink);
  border-radius: 10px;
  font: inherit;
}
.bookmark-title:hover strong {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.site {
  display: grid;
  place-items: center;
  flex: none;
  position: relative;
  width: 34px;
  height: 34px;
  background: var(--accent);
  color: var(--green);
  font-size: 17px;
  font-weight: 650;
  border-radius: 9px;
}
.site img {
  position: absolute;
  inset: 6px;
  object-fit: contain;
  background: var(--accent);
}
.text {
  min-width: 0;
  display: grid;
  gap: 4px;
}
strong {
  font-size: 15px;
  line-height: 1.3;
  overflow-wrap: anywhere;
  display: -webkit-box;
  line-clamp: 2;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
small,
.where {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--muted);
  font-size: 13px;
}
.compact {
  border-radius: 9px;
}
.compact .bookmark-title {
  align-items: center;
  min-height: 44px;
  padding: 7px 9px;
  gap: 8px;
}
.compact .site {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  font-size: 14px;
}
.compact .site img {
  inset: 4px;
  width: 18px;
  height: 18px;
}
.compact strong {
  display: block;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 14px;
}
footer:not([hidden]) {
  display: flex;
  align-items: center;
  padding: 0 5px 5px;
  gap: 1px;
}
footer :global(.button.icon-only) {
  background: transparent;
  border: none;
}
footer :global(.button.icon-only:hover),
.where:hover {
  background: var(--accent);
}
.where {
  flex: 1;
  min-width: 0;
  border: none;
  text-align: start;
  background: none;
  padding: 6px 3px;
  border-radius: 5px;
}
@media (max-width: 700px) {
  footer :global(.button.icon-only) {
    min-height: 40px;
    width: 40px;
  }
  .where {
    min-height: 40px;
  }
}
</style>
