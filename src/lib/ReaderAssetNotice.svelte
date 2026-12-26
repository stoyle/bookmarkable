<script lang="ts">
import PublisherCaptureNotice from "./PublisherCaptureNotice.svelte";
import {
  assetBlockReasons,
  assetNoticeDetail,
  assetNoticeTitle,
  type BlockedReaderAsset,
} from "./reader-asset-notice.ts";

let { blocked }: { blocked: BlockedReaderAsset[] } = $props();
</script>

{#if blocked.length}
  <div class="asset-notice">
    <PublisherCaptureNotice
      notice={{ title: assetNoticeTitle, detail: assetNoticeDetail(blocked) }}>
      {#snippet technicalDetails()}
        <details>
          <summary>Affected domains</summary>
          <ul>
            {#each blocked as { hostname, reason } (`${hostname}:${reason}`)}
              <li><strong>{hostname}</strong> — {assetBlockReasons[reason]}</li>
            {/each}
          </ul>
        </details>
      {/snippet}
    </PublisherCaptureNotice>
  </div>
{/if}

<style>
.asset-notice {
  margin-block-end: 16px;
}
details {
  margin-top: 4px;
  color: var(--muted);
  overflow-wrap: anywhere;
}
summary {
  width: fit-content;
  cursor: pointer;
  padding-block: 6px;
}
ul {
  margin: 0;
  padding-inline-start: 20px;
}
</style>
