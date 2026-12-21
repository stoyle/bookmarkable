<script lang="ts">
let { label, name, value, disabled = false, oncancel, destructive = true }: {
  label: string;
  name?: string;
  value?: string;
  disabled?: boolean;
  oncancel?: () => void;
  destructive?: boolean;
} = $props();

function cancel(event: MouseEvent & { currentTarget: HTMLButtonElement }) {
  if (oncancel) return oncancel();
  const button = event.currentTarget;
  const details = button.closest("details");
  button.form?.reset();
  if (details) {
    details.open = false;
    details.querySelector<HTMLElement>(":scope > summary")?.focus();
  }
}
</script>

<div class="utility-nav">
  <button type="button" class="button quiet" {disabled}
    onclick={cancel}>Cancel</button>
  <button type="submit" class={["button quiet", { destructive }]} {name} {value}
    {disabled}>{label}</button>
</div>

<style>
.button.destructive {
  color: var(--error);
}
</style>
