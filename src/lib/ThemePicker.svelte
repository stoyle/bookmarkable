<script lang="ts">
import { fromAction } from "svelte/attachments";
import { onDestroy } from "svelte";
import Icon from "./Icon.svelte";
import { dismissibleDialog } from "./popup-dismissal.ts";
import { applyTheme, deviceTheme, readTheme, type Theme, themeGroups, themeKey } from "./theme.ts";

let { compact = false }: { compact?: boolean } = $props();
let dialog: HTMLDialogElement;
let draft = $state<Theme>("light");
let previousTheme: Theme | undefined;

function open() {
  const { theme, themePreference } = document.documentElement.dataset;
  previousTheme = readTheme(themePreference ?? theme);
  draft = previousTheme;
  dialog.showModal();
  dialog.querySelector<HTMLInputElement>(`input[value="${draft}"]`)?.focus();
}

function restoreTheme() {
  if (previousTheme === undefined) return;
  applyTheme(document.documentElement, previousTheme);
  previousTheme = undefined;
}

function apply(event: SubmitEvent) {
  event.preventDefault();
  applyTheme(document.documentElement, draft);
  try {
    localStorage.setItem(themeKey, draft);
  } catch {
    // The selected theme still applies to the current page.
  }
  previousTheme = undefined;
  dialog.close();
}

onDestroy(restoreTheme);
</script>

<button
  type="button"
  class={["button quiet theme-toggle", { "theme-compact": compact }]}
  title="Choose theme"
  aria-haspopup="dialog"
  onclick={open}>
  <Icon name="palette" size={17} />
  <span class={{ "visually-hidden": compact }}>Choose theme</span>
</button>

<dialog
  class="app-dialog theme-dialog"
  aria-labelledby="theme-heading"
  bind:this={dialog}
  {@attach fromAction(dismissibleDialog)}
  onclose={restoreTheme}>
  <header class="dialog-heading">
    <h2 id="theme-heading">Choose a theme</h2>
    <button
      class="button icon-only"
      type="button"
      aria-label="Close theme picker"
      onclick={() => dialog.close()}>
      <Icon name="close" size={17} />
    </button>
  </header>

  <form onsubmit={apply}>
    <fieldset class="theme-options">
      <legend class="visually-hidden">Appearance</legend>
      {#each themeGroups as group (group.name)}
        <section aria-label={group.name}>
          <h3>{group.name}</h3>
          <div class="theme-grid">
            {#each group.themes as theme (theme.id)}
              <label class="theme-option">
                <input
                  class="visually-hidden"
                  type="radio"
                  name="theme"
                  value={theme.id}
                  bind:group={draft}
                  onchange={() => applyTheme(document.documentElement, theme.id)}>
                <span class="theme-card">
                  <span class="theme-preview" data-theme={theme.id} aria-hidden="true">
                    <span class="theme-preview-sidebar"><i></i><i></i><i></i></span>
                    <span class="theme-preview-article"><span>Aa</span><i></i><i></i></span>
                  </span>
                  <span class="theme-name">
                    {theme.name}
                    {#if draft === theme.id}
                      <Icon name="check" size={15} />
                    {/if}
                  </span>
                </span>
              </label>
            {/each}
          </div>
        </section>
      {/each}
      <label class="theme-option">
        <input
          class="visually-hidden"
          type="radio"
          name="theme"
          value={deviceTheme}
          bind:group={draft}
          onchange={() => applyTheme(document.documentElement, deviceTheme)}>
        <span class="theme-card theme-device">
          <span class="theme-name">
            Follow device appearance
            {#if draft === deviceTheme}
              <Icon name="check" size={15} />
            {/if}
          </span>
          <small>Switch between Slate Light and Slate Dark automatically.</small>
        </span>
      </label>
    </fieldset>
    <footer class="dialog-actions">
      <button class="button quiet" type="button" onclick={() => dialog.close()}>Cancel</button>
      <button class="button primary" type="submit">Apply theme</button>
    </footer>
  </form>
</dialog>
