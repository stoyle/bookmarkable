<script lang="ts">
import { enhance } from "$app/forms";
import { transcriptLimit, youtubeEmbedUrl } from "./youtube.ts";
import Icon from "./Icon.svelte";

let {
  video,
  title,
  privateMode,
  importAction,
  saved,
}: {
  video: string;
  title: string;
  privateMode: boolean;
  importAction: string | null;
  saved: boolean;
} = $props();
let loaded = $state(false);
let text = $state("");
let saving = $state(false);
let fileError = $state("");

async function readFile(fileInput: HTMLInputElement) {
  const file = fileInput.files?.[0];
  if (!file) return;
  fileError = "";
  try {
    if (file.size <= transcriptLimit * 4) {
      const content = await file.text();
      if (content.length <= transcriptLimit && !content.includes("\0")) {
        text = content;
        return;
      }
    }
    fileError = "Choose a plain text file of up to 100,000 characters.";
  } catch {
    fileError = "Could not read this file. Paste the text below instead.";
  } finally {
    fileInput.value = "";
  }
}
</script>

<section class="video" aria-label="YouTube video">
  {#if privateMode}
    <p>Private mode blocks the embedded player.</p>
  {:else if loaded}
    <iframe
      title={`YouTube video: ${title}`}
      src={youtubeEmbedUrl(video)}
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
        class={loaded ? "button quiet" : "button primary"}
        aria-describedby={loaded ? undefined : "video-privacy"}
        onclick={() => (loaded = !loaded)}>
        {loaded ? "Unload player" : "Load YouTube player"}
      </button>
    {/if}
    <a
      class="button quiet"
      href={`https://www.youtube.com/watch?v=${video}`}
      target="_blank"
      rel="noreferrer">
      <Icon name="external" size={16} /> View transcript on YouTube
    </a>
  </div>
  <p>
    For the transcript, open the video on YouTube and choose <strong>Show transcript</strong> in the
    description, if available.
  </p>
  {#if importAction}
    <details>
      <summary>Import transcript</summary>
      <form
        method="POST"
        action={importAction}
        enctype="multipart/form-data"
        {@attach enhance(() => {
          saving = true;
          return async ({ update }) => {
            try {
              await update({ reset: false });
            } finally {
              saving = false;
            }
          };
        })}>
        <p>
          Only import text you have permission to save. It becomes a searchable private copy you can
          highlight and share with connected assistants that have library access.
        </p>
        <label
          >Load a text file
          <input
            type="file"
            accept=".txt,text/plain"
            onchange={(event) => readFile(event.currentTarget)}>
        </label>
        {#if fileError}
          <p role="alert">{fileError}</p>
        {/if}
        <label
          >Transcript
          <textarea
            name="transcript"
            placeholder="Paste text here or choose a file above"
            rows="8"
            required
            maxlength={transcriptLimit}
            bind:value={text}></textarea>
        </label>
        <button type="submit" class="button primary" disabled={saving || !text.trim()}>
          {saving ? "Saving…" : "Save transcript"}
        </button>
      </form>
    </details>
  {:else if saved}
    <h2>Saved transcript</h2>
  {/if}
</section>

<style>
.video,
form,
label {
  display: grid;
  min-width: 0;
  gap: 12px;
}
.video {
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
form {
  margin-top: 12px;
}
form button {
  justify-self: start;
}
input,
textarea {
  width: 100%;
  min-width: 0;
}
</style>
