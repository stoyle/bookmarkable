<script lang="ts">
import { fromAction } from "svelte/attachments";
import { enhance } from "$app/forms";
import { dismissiblePopup } from "./popup-dismissal.ts";
import Icon from "./Icon.svelte";
import ConfirmationActions from "./ConfirmationActions.svelte";

let { id, title, action }: { id: string; title: string; action: string } = $props();
</script>

<details
  class="remove-feed"
  {@attach fromAction(dismissiblePopup)}
  ontoggle={({ currentTarget }) => {
    if (currentTarget.open) currentTarget.querySelector("button")?.focus();
  }}>
  <summary class="button quiet" aria-label={`Unsubscribe from ${title}`}>
    <Icon name="close" size={16} /> Unsubscribe
  </summary>
  <form method="POST" {action} {@attach fromAction(enhance)}>
    <input type="hidden" name="feed" value={id}>
    <p>
      Unsubscribing removes this feed and its items from Feeds. Saved bookmarks stay in your
      library.
    </p>
    <ConfirmationActions label="Confirm unsubscribe" />
  </form>
</details>

<style>
.remove-feed[open] {
  flex: 1 0 100%;
  padding-block-start: 8px;
  border-top: 1px solid var(--line);
}
.remove-feed[open] > summary {
  display: none;
}
.remove-feed p {
  margin: 0 0 8px;
  font-size: 0.9rem;
}
</style>
