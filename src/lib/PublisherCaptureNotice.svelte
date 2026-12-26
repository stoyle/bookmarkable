<script lang="ts">
import type { Snippet } from "svelte";
import Icon from "./Icon.svelte";
import type { PublisherNotice } from "./publisher-capture-notice.ts";

let {
  notice,
  hint,
  originalUrl,
  technicalDetails,
}: {
  notice: PublisherNotice;
  hint?: string;
  originalUrl?: string;
  technicalDetails?: Snippet;
} = $props();
</script>

<div class="publisher-notice">
  <span class="notice-icon" aria-hidden="true"><Icon name="info" size={18} /></span>
  <div class="notice-content">
    <strong>{notice.title}</strong>
    <p>{notice.detail}</p>
    {#if hint}
      <p>{hint}</p>
    {/if}
    {#if originalUrl}
      <p>
        <a class="original-link" href={originalUrl} target="_blank" rel="noreferrer"
          >Open original</a
        >
      </p>
    {/if}
    {#if technicalDetails}
      {@render technicalDetails()}
    {:else if notice.technical}
      <details>
        <summary>Technical details</summary>
        <p>
          {#if notice.technical.directive}
            <code>{notice.technical.directive}</code>{" · "}
          {/if}{notice.technical.source}
        </p>
      </details>
    {/if}
  </div>
</div>

<style>
.publisher-notice {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  color: var(--ink);
  font-size: 0.875rem;
}
.notice-icon {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--accent);
}
.notice-content p {
  margin: 3px 0 0;
  color: var(--muted);
  overflow-wrap: anywhere;
}
.original-link {
  font-weight: 650;
}
code {
  padding: 1px 4px;
  border-radius: 4px;
  color: var(--ink);
  background: var(--accent);
}
details {
  margin-top: 6px;
  color: var(--muted);
}
summary {
  width: fit-content;
  cursor: pointer;
}
</style>
