<script lang="ts">
import Icon from "./Icon.svelte";
import { readTheme, type Theme, themeGroups, themeKey } from "./theme.ts";

let { compact = false }: { compact?: boolean } = $props();
let dialog: HTMLDialogElement;
let draft = $state<Theme>("light");

function open() {
  draft = readTheme(document.documentElement.dataset.theme);
  dialog.showModal();
  dialog.querySelector<HTMLInputElement>(`input[value="${draft}"]`)?.focus();
}

function apply(event: SubmitEvent) {
  event.preventDefault();
  document.documentElement.dataset.theme = draft;
  try {
    localStorage.setItem(themeKey, draft);
  } catch {
    // The selected theme still applies to the current page.
  }
  dialog.close();
}

function dismissFromBackdrop(event: MouseEvent) {
  if (event.target !== dialog) return;
  const { top, bottom, left, right } = dialog.getBoundingClientRect();
  if (
    event.clientX < left || event.clientX >= right ||
    event.clientY < top || event.clientY >= bottom
  ) {
    dialog.close();
  }
}
</script>

<svelte:window onclick={dismissFromBackdrop} />

<button
  type="button"
  class="button quiet theme-toggle"
  class:theme-compact={compact}
  title="Choose theme"
  aria-haspopup="dialog"
  onclick={open}
>
  <Icon name="palette" size={17} />
  <span class:visually-hidden={compact}>Choose theme</span>
</button>

<dialog class="app-dialog theme-dialog" aria-labelledby="theme-heading"
  bind:this={dialog}>
  <header class="dialog-heading">
    <h2 id="theme-heading">Choose a theme</h2>
    <button class="button icon-only" type="button"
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
                <input class="visually-hidden" type="radio" name="theme" value={theme.id} bind:group={draft}>
                <span class="theme-card">
                  <span class="theme-preview" data-theme={theme.id} aria-hidden="true">
                    <span class="theme-preview-sidebar"><i></i><i></i><i></i></span>
                    <span class="theme-preview-article"><span>Aa</span><i></i><i></i></span>
                  </span>
                  <span class="theme-name">
                    {theme.name}
                    {#if draft === theme.id}<Icon name="check" size={15} />{/if}
                  </span>
                </span>
              </label>
            {/each}
          </div>
        </section>
      {/each}
    </fieldset>
    <footer class="dialog-actions">
      <button class="button quiet" type="button"
        onclick={() => dialog.close()}>Cancel</button>
      <button class="button primary" type="submit">Apply theme</button>
    </footer>
  </form>
</dialog>
