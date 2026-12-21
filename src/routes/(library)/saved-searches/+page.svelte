<script lang="ts">
import { fromAction } from "svelte/attachments";
import { enhance } from "$app/forms";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
</script>

<svelte:head>
  <title>Saved searches · Bookmarkable</title>
</svelte:head>

<main class="utility-page">
  <h1>Saved searches</h1>
  <p class="status" role="status">{form?.message ?? ""}</p>
  {#if form?.error}<p class="status failure" role="alert">{form.error}</p>{/if}
  {#each data.searches as search (search.id)}
    <section class="utility-row saved-search-row">
      <div>
        <h2><a href={search.path}>{search.name}</a></h2>
        <details>
          <summary>Edit search</summary>
          <form class="utility-nav" action="?/rename" method="POST" {@attach fromAction(enhance, () => () => ({update}) => update({reset:false}))}>
            <input name="id" type="hidden" value={search.id}>
            <label>
              <span class="visually-hidden">New name for {search.name}</span>
              <input name="name" maxlength="80" required value={search.name}>
            </label>
            <button class="button quiet">Rename</button>
          </form>
          <form action="?/remove" method="POST" {@attach fromAction(enhance)}>
            <input name="id" type="hidden" value={search.id}>
            <button class="button quiet">Remove saved search</button>
          </form>
        </details>
      </div>
    </section>
  {:else}
    <p>Run a search or apply a filter in the library, then choose <strong>Save search</strong>.</p>
  {/each}
</main>
