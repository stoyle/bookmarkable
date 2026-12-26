<script lang="ts">
import type { Attachment } from "svelte/attachments";
import Icon from "./Icon.svelte";

interface FeedIssue {
  id: string;
  title: string;
  url: string;
  refresh_error: string | null;
  refreshed_at: Date | null;
}

let {
  issues,
  checking,
  refreshTime,
  formatDate,
  action,
  enhanceForm,
}: {
  issues: FeedIssue[];
  checking: boolean;
  refreshTime: Date | null;
  formatDate: (date: Date) => string;
  action: string;
  enhanceForm: Attachment<HTMLFormElement>;
} = $props();
</script>

{#snippet status()}
  {#if checking}
    <span class="checking" role="status"
      ><span class="loading-spinner" aria-hidden="true"></span
      ><span class="checking-label">Checking feeds…</span></span
    >
  {:else if refreshTime}
    <span class="check-time"
      >Checked <time datetime={refreshTime.toISOString()}>{formatDate(refreshTime)}</time></span
    >
  {:else}
    <span class="check-time">Awaiting first check…</span>
  {/if}
{/snippet}

{#if issues.length}
  <details>
    <summary>
      {@render status()}
      <span class="count"
        >{issues.length} {issues.length === 1 ? "feed issue" : "feed issues"}
        <Icon name="chevron-down" size={15} /></span
      >
    </summary>
    <ul>
      {#each issues as feed (feed.id)}
        {const name = $derived(feed.title || new URL(feed.url).hostname)}
        <li>
          <div>
            <strong>{name}</strong>
            <div>{feed.refresh_error}</div>
            {#if feed.refreshed_at}
              Last success
              <time datetime={feed.refreshed_at.toISOString()}
                >{formatDate(feed.refreshed_at)}</time
              >
            {/if}
          </div>
          <form method="POST" {action} {@attach enhanceForm}>
            <button
              type="submit"
              class="button quiet"
              name="feed"
              value={feed.id}
              aria-label={`Retry ${name}`}
              disabled={checking}>
              Retry
            </button>
          </form>
        </li>
      {/each}
    </ul>
  </details>
{:else}
  <p>{@render status()}</p>
{/if}

<style>
p,
summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  align-content: center;
  gap: 2px 12px;
  min-height: 34px;
  margin: 0;
}
summary {
  width: fit-content;
  list-style: none;
  cursor: pointer;
}
summary::-webkit-details-marker {
  display: none;
}
.count,
.checking {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.count {
  color: var(--green);
  font-weight: 600;
}
summary:hover .count {
  text-decoration: underline;
}
details[open] .count :global(svg) {
  transform: rotate(180deg);
}
ul {
  clear: both;
  max-height: min(40dvh, 20rem);
  overflow-y: auto;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  border-block: 1px solid var(--line);
}
li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 10px 3px;
  overflow-wrap: anywhere;
}
li + li {
  border-top: 1px solid var(--line);
}
strong {
  color: var(--ink);
}
@media (max-width: 700px) {
  summary .count {
    order: -1;
  }
  details:not([open]) .check-time {
    display: none;
  }
  details:not([open]) .checking-label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  li time {
    display: inline-block;
    max-width: 100%;
  }
  p {
    min-height: 0;
    padding-block-end: 6px;
  }
  summary,
  .button {
    min-height: 44px;
  }
}
</style>
