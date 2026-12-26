<script lang="ts">
let {
  result,
  href,
  toast = false,
}: {
  toast?: boolean;
  result: { message?: string; error?: string } | null | undefined;
  href?: string;
} = $props();
let recent = $state(false);

$effect(() => {
  const message = toast && (result?.message || result?.error);
  recent = Boolean(message);
  if (!message) return;
  const timer = window.setTimeout(() => (recent = false), 4500);
  return () => window.clearTimeout(timer);
});
</script>

{#if result?.error || result?.message}
  <p
    class={["status", { "list-action-feedback": toast, recent, failure: result.error }]}
    role={result.error ? "alert" : "status"}>
    {result.error || result.message}
    {#if href && !result.error}
      <a {href}>View bookmark</a>
    {/if}
  </p>
{/if}
