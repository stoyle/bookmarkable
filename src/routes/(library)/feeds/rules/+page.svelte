<script lang="ts">
import EmptyState from "#lib/EmptyState.svelte";
import ActionFeedback from "#lib/ActionFeedback.svelte";
import PageHeader from "#lib/PageHeader.svelte";
import { fromAction } from "svelte/attachments";
import ConfirmationActions from "#lib/ConfirmationActions.svelte";
import { enhance, type SubmitFunction } from "$app/forms";
import { page } from "$app/state";
import { onMount } from "svelte";
import MultiChoicePicker from "#lib/MultiChoicePicker.svelte";
import Icon from "#lib/Icon.svelte";
import { dismissiblePopup } from "#lib/popup-dismissal.ts";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
let draft = $derived(form?.draft ?? data.draft);
let booleanEnabled = $derived(draft.boolean ?? false);
let titleOnly = $derived(draft.titleOnly);
let feedNames = $derived(new Map(data.feeds.map(({ id, name }) => [id, name])));
let folderNames = $derived(new Map(data.folders.map(({ id, name }) => [id, name])));
let selectedScopes = $derived(draft.scopes);
let choices = $derived([
  ...data.feeds.map(({ id, name, url }) => ({
    value: `feed:${id}`,
    label: name,
    searchText: url,
  })),
  ...data.folders.map(({ id, name }) => ({
    value: `folder:${id}`,
    label: `Folder: ${name}`,
  })),
]);
let scopes = $derived([
  ...choices,
  ...draft.scopes
    .filter((value) => value !== "all" && !choices.some((choice) => choice.value === value))
    .map((value) => ({
      value,
      label: value.startsWith("folder:") ? "Unavailable folder" : "Unavailable feed",
    })),
]);
let previewing = $state(false);
let previewStale = $state(false);
let saving = $state(false);
let timeZone = $state("UTC");
onMount(() => {
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
});

function action(name: string) {
  const context = new URLSearchParams();
  for (const key of ["rule", "feed", "item", "new"]) {
    const value = page.url.searchParams.get(key);
    if (value) context.set(key, value);
  }
  return `?/${name}${context.size ? `&${context}` : ""}`;
}

const previewForm: SubmitFunction = ({ cancel }) => {
  if (previewing) return cancel();
  previewing = true;
  return async ({ update }) => {
    try {
      await update({ reset: false, invalidateAll: false });
      previewStale = false;
    } finally {
      previewing = false;
    }
  };
};

const saveForm: SubmitFunction = ({ cancel }) => {
  if (saving) return cancel();
  saving = true;
  return async ({ update }) => {
    try {
      await update();
    } finally {
      saving = false;
    }
  };
};
</script>

<svelte:head>
  <title>Feed hide rules · Bookmarkable</title>
</svelte:head>

<main class="utility-page">
  <PageHeader title="Feed hide rules" back={{ href: "/feeds", label: "Back to Feeds" }}>
    <nav class="utility-nav" aria-label="Feed hide rules navigation">
      <a class="button quiet" href="/feeds?view=all&hidden=1">Hidden items</a>
      {#if !data.creating}
        <a class="button primary" href="/feeds/rules?new=1"
          ><Icon name="plus" size={16} /> New rule</a
        >
      {/if}
    </nav>
  </PageHeader>
  <ActionFeedback result={form} />

  {#if data.creating || form?.draft}
    <section class="rule-section" aria-labelledby="rule-editor">
      <h2 id="rule-editor">{data.editing ? "Edit hide rule" : "New hide rule"}</h2>
      {#if data.example}
        <p>Creating a rule from <strong>{data.example}</strong>.</p>
      {/if}
      <form
        method="POST"
        action={action("preview")}
        {@attach fromAction(enhance, () => previewForm)}
        oninput={() => (previewStale = true)}>
        <fieldset class="rule-fields" disabled={previewing || saving}>
          <label
            >Rule name
            <input name="name" value={draft.name} maxlength="100" required>
          </label>
          <MultiChoicePicker
            name="scope"
            label="Applies to"
            options={scopes}
            bind:value={selectedScopes}
            onchange={() => (previewStale = true)} />
          <div class="rule-options">
            <label class="rule-checkbox">
              <input type="checkbox" name="boolean" value="1" bind:checked={booleanEnabled}> Use
              Boolean expressions
            </label>
            <label class="rule-checkbox">
              <input type="checkbox" name="titleOnly" value="1" bind:checked={titleOnly}> Match
              titles only
            </label>
          </div>
          <label
            >Words or phrases
            <textarea
              name="terms"
              value={draft.terms}
              rows="4"
              maxlength="1800"
              required
              aria-describedby="rule-terms-help"></textarea>
          </label>
          <div class="rule-pattern-help" id="rule-terms-help">
            <p>Matches in {titleOnly ? "titles" : "titles and summaries"} are case-insensitive.</p>
            {#if booleanEnabled}
              <p>
                Use uppercase <code>AND</code> and <code>OR</code>. Parentheses group terms, and
                <code>AND</code> takes precedence over <code>OR</code>.
              </p>
              <p><code>("Black Friday" OR "Cyber Monday")</code> matches either phrase.</p>
              <details>
                <summary>More examples</summary>
                <ul>
                  <li>
                    <code>sponsored AND ("Black Friday" OR "Cyber Monday")</code> requires
                    <code>sponsored</code> and either phrase.
                  </li>
                  <li>
                    <code>"Buy AND Save"</code> matches the phrase with the word <code>AND</code> in
                    it.
                  </li>
                </ul>
              </details>
            {:else}
              <p>Enter one phrase per line. An item matches if it contains any of those phrases.</p>
            {/if}
          </div>
          <label
            >Hide through (optional)
            <input type="date" name="expiresOn" max="9998-12-31" value={draft.expiresOn}>
          </label>
          <div class="utility-nav">
            <button type="submit" class="button quiet">
              {previewing ? "Previewing…" : "Preview matches"}
            </button>
            <a class="button quiet" href="/feeds/rules">Cancel</a>
          </div>
        </fieldset>
      </form>
      {#if form?.preview && form.draft && !previewStale}
        {const preview = $derived(form.preview)}
        {const reviewed = $derived(form.draft)}
        <div class="rule-preview">
          <p role="status">
            {preview.count} matching {preview.count === 1 ? "item" : "items"} in your feeds,
            {preview.unread} unread.
            {#if preview.alreadyHidden}
              {preview.alreadyHidden} already hidden. {preview.count - preview.alreadyHidden} newly
              hidden if enabled and active.
            {/if}
          </p>
          {#if preview.examples.length}
            <ul>
              {#each preview.examples as item (item.id)}
                <li>
                  <strong>{item.title}</strong><br><small
                    >{item.feed}{#if item.term}
                      · Matched “{item.term}”
                    {/if}</small
                  >
                </li>
              {/each}
            </ul>
          {/if}
          <form method="POST" action={action("save")} {@attach fromAction(enhance, () => saveForm)}>
            <input type="hidden" name="name" value={reviewed.name}>
            <input type="hidden" name="terms" value={reviewed.terms}>
            {#each reviewed.scopes as scope (scope)}
              <input type="hidden" name="scope" value={scope}>
            {/each}
            <input type="hidden" name="boolean" value={reviewed.boolean ? "1" : "0"}>
            <input type="hidden" name="titleOnly" value={reviewed.titleOnly ? "1" : "0"}>
            <input type="hidden" name="expiresOn" value={reviewed.expiresOn}>
            <input type="hidden" name="timeZone" value={timeZone}>
            <button type="submit" class="button primary" disabled={previewing || saving}>
              {saving ? "Saving…" : "Save rule"}
            </button>
          </form>
        </div>
      {/if}
    </section>
  {/if}

  {#if !data.creating && !form?.draft && data.rules.length}
    <ul class="rule-list" aria-label="Saved hide rules">
      {#each data.rules as rule (rule.id)}
        {const scope = $derived(
          rule.feed_ids === null
            ? "All feeds"
            : [
                ...rule.feed_ids.map((id) => feedNames.get(id) ?? "Unavailable feed"),
                ...(rule.folder_ids ?? []).map((id) =>
                  folderNames.get(id) ? `Folder: ${folderNames.get(id)}` : "Unavailable folder",
                ),
              ].join(", "),
        )}
        <li>
          <div>
            <strong>{rule.name}</strong>
            <small>{scope} · {rule.expression ?? rule.terms.join(", ")}</small>
            {#if !rule.enabled}
              <small>Paused</small>
            {:else if rule.expired}
              <small>Expired</small>
            {:else if rule.expires_on}
              <small>Hide through <time datetime={rule.expires_on}>{rule.expires_on}</time></small>
            {/if}
          </div>
          <div class="utility-nav">
            <a
              class="button quiet"
              href={`/feeds/rules?rule=${rule.id}`}
              aria-label={`Edit ${rule.name}`}
              >Edit</a
            >
            {#if !rule.expired}
              <form method="POST" action="?/toggle" {@attach fromAction(enhance)}>
                <input type="hidden" name="id" value={rule.id}>
                <button
                  type="submit"
                  class="button quiet"
                  name="enabled"
                  value={rule.enabled ? "off" : "on"}
                  aria-label={`${rule.enabled ? "Pause" : "Enable"} ${rule.name}`}>
                  {rule.enabled ? "Pause" : "Enable"}
                </button>
              </form>
            {/if}
            <details
              class="remove-rule"
              {@attach fromAction(dismissiblePopup)}
              ontoggle={({ currentTarget }) => {
                if (currentTarget.open) currentTarget.querySelector("button")?.focus();
              }}>
              <summary class="button quiet" aria-label={`Remove ${rule.name}`}>Remove</summary>
              <form method="POST" action="?/remove" {@attach fromAction(enhance)}>
                <input type="hidden" name="id" value={rule.id}>
                <ConfirmationActions label="Remove rule" />
              </form>
            </details>
          </div>
        </li>
      {/each}
    </ul>
  {:else if !data.creating && !form?.draft}
    <EmptyState icon="rules" title="No hide rules yet">
      <p>
        Create a rule to hide matching items from Feeds. You can still find them in Hidden items.
      </p>
    </EmptyState>
  {/if}
</main>

<style>
.rule-section {
  max-width: 38rem;
  padding-block: 8px 24px;
}
.rule-fields {
  display: grid;
  gap: 10px;
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}
.rule-fields label:not(.rule-checkbox) {
  display: grid;
  gap: 4px;
}
.rule-fields input:not([type="checkbox"]) {
  min-height: 44px;
  max-width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--control-border);
  border-radius: 8px;
  background: var(--surface);
  color: var(--ink);
}
.rule-pattern-help {
  color: var(--muted);
  font-size: 0.875rem;
  overflow-wrap: anywhere;
}
.rule-pattern-help p,
.rule-pattern-help ul {
  margin: 0 0 6px;
}
.rule-pattern-help ul {
  padding-inline-start: 20px;
}
.rule-pattern-help summary {
  cursor: pointer;
}
.rule-options {
  display: flex;
  flex-wrap: wrap;
  gap: 0 16px;
}
.rule-checkbox {
  display: flex;
  align-items: center;
  gap: 7px;
  min-height: 36px;
}
.rule-checkbox input {
  inline-size: 19px;
  block-size: 19px;
  border-radius: 4px;
}
.rule-fields:enabled .rule-checkbox {
  cursor: pointer;
}
.rule-list small,
.rule-preview small {
  color: var(--muted);
}
.rule-list {
  display: grid;
  gap: 10px;
  padding: 0;
  list-style: none;
}
.rule-list li {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: start;
  gap: 8px 16px;
  padding-block: 8px;
  border-bottom: 1px solid var(--line);
  overflow-wrap: anywhere;
}
.rule-list small {
  display: block;
}
.rule-preview p {
  margin-bottom: 8px;
}
.rule-preview ul {
  padding-inline-start: 20px;
  margin-block: 0 12px;
  overflow-wrap: anywhere;
}
.remove-rule[open] > summary {
  display: none;
}
</style>
