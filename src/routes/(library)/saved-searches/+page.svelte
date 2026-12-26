<script lang="ts">
import EmptyState from "#lib/EmptyState.svelte";
import Icon from "#lib/Icon.svelte";
import PageHeader from "#lib/PageHeader.svelte";
import ActionFeedback from "#lib/ActionFeedback.svelte";
import ConfirmationActions from "#lib/ConfirmationActions.svelte";
import { fromAction } from "svelte/attachments";
import { enhance } from "$app/forms";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
</script>

<svelte:head>
  <title>Saved searches · Bookmarkable</title>
</svelte:head>

<main class="utility-page">
  <PageHeader title="Saved searches" />
  <ActionFeedback result={form} />

  {#each data.searches as search (search.id)}
    <section class="utility-row saved-search-row">
      <h2><a href={search.path}>{search.name}</a></h2>
      <details name="manage-search">
        <summary class="button quiet" aria-label={`Rename ${search.name}`}>
          <Icon name="edit" size={16} /> Rename
        </summary>
        <form
          class="utility-nav"
          action="?/rename"
          method="POST"
          {@attach fromAction(enhance, () => ({ formElement }) => async ({ result, update }) => {
            await update({ reset: false });
            const details = formElement.closest("details");
            if (result.type === "success" && details) details.open = false;
          })}>
          <input name="id" type="hidden" value={search.id}>
          {#key search.name}
            <label>
              <span class="visually-hidden">New name for {search.name}</span>
              <input name="name" maxlength="80" required value={search.name}>
            </label>
          {/key}
          <ConfirmationActions label="Save" destructive={false} />
        </form>
      </details>
      <details name="manage-search">
        <summary class="button quiet" aria-label={`Remove saved search ${search.name}`}>
          <Icon name="trash" size={16} /> Remove
        </summary>
        <form action="?/remove" method="POST" {@attach fromAction(enhance)}>
          <input name="id" type="hidden" value={search.id}>
          <p>
            Remove “{search.name}” from saved searches? Your bookmarks will stay in the library.
          </p>
          <ConfirmationActions label="Remove saved search" />
        </form>
      </details>
    </section>
  {:else}
    <EmptyState icon="saved-search" title="No saved searches yet">
      <p>
        Run a search or apply a filter in the library, then choose <strong>Save search</strong>.
      </p>
      <a href="/library">Browse the library <Icon name="arrow-right" size={15} /></a>
    </EmptyState>
  {/each}
</main>
