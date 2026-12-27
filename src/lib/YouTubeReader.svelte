<script lang="ts">
import { youtubeEmbedUrl, type YouTubePlayer } from "./youtube.ts";
import Icon from "./Icon.svelte";

let {
  video,
  title,
  privateMode,
  saved,
}: {
  video: string;
  title: string;
  privateMode: boolean;
  saved: boolean;
} = $props();
let player = $state<YouTubePlayer | null>(null);
</script>

<section class="video" aria-label="YouTube video">
  {#if privateMode}
    <p>Private mode blocks the player. Switch to Proxied or Direct to load it here.</p>
  {:else if player}
    <iframe
      title={`YouTube video: ${title}`}
      src={youtubeEmbedUrl(video, player)}
      referrerpolicy="strict-origin"
      allow="encrypted-media; picture-in-picture; fullscreen"
      allowfullscreen></iframe>
  {:else}
    <p id="video-privacy">
      Loading the player connects your browser to YouTube and shares your IP address and this site’s
      origin.
    </p>
  {/if}
  <div class="actions">
    {#if !privateMode}
      <button
        type="button"
        class={player ? "button quiet" : "button primary"}
        aria-describedby={player ? undefined : "video-privacy"}
        onclick={() => (player = player ? null : "enhanced")}>
        {player ? "Unload player" : "Load YouTube player"}
      </button>
    {/if}
    <a
      class="button quiet"
      href={`https://www.youtube.com/watch?v=${video}`}
      target="_blank"
      rel="noreferrer">
      <Icon name="external" size={16} /> Watch on YouTube
    </a>
  </div>
  {#if !privateMode && player === "enhanced"}
    <details>
      <summary>Player not loading?</summary>
      <p id="standard-privacy">
        The standard YouTube player may use cookies and your signed-in account. Switching applies
        only to this video until you unload the player.
      </p>
      <button
        type="button"
        class="button quiet"
        aria-describedby="standard-privacy"
        onclick={() => (player = "standard")}>
        Try standard player
      </button>
    </details>
  {/if}
  {#if saved}
    <h2>Saved transcript</h2>
  {:else}
    <details>
      <summary>Where’s the transcript?</summary>
      <p>
        Choose <strong>Watch on YouTube</strong>. Below the video, expand the description with
        <strong>…more</strong>, then scroll to <strong>Show transcript</strong>. This option is
        available for videos with captions.
      </p>
    </details>
  {/if}
</section>

<style>
.video {
  display: grid;
  min-width: 0;
  gap: 12px;
  margin-bottom: 24px;
}
p {
  margin: 0;
  color: var(--muted);
  line-height: 1.5;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
iframe {
  width: 100%;
  aspect-ratio: 16 / 9;
  min-height: 200px;
  border: 0;
  background: black;
}
details,
h2 {
  border-top: 1px solid var(--line);
  padding-top: 16px;
  margin: 6px 0 0;
}
summary {
  cursor: pointer;
  font-weight: 600;
}
details button,
details p {
  margin-top: 10px;
}
</style>
