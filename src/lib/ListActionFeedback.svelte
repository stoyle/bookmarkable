<script lang="ts">
let { result, href }: {
  result: { message?: string; error?: string } | null | undefined;
  href?: string;
} = $props();
let recent = $state(false);

$effect(() => {
  const message = result?.message || result?.error;
  recent = Boolean(message);
  if (!message) return;
  const timer = window.setTimeout(() => recent = false, 4500);
  return () => window.clearTimeout(timer);
});
</script>

{#if result?.error || result?.message}
  <p class="status list-action-feedback" class:recent
  class:failure={result.error}
  role={result.error ? "alert" : "status"}>
    {result.error ?? result.message}
    {#if href && !result.error}<a href={href}>View bookmark</a>{/if}
  </p>
{/if}
