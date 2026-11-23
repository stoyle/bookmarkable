<script lang="ts">
import { bookPages, bookRibbon } from "./brand-mark.ts";
</script>

<svg class="brand-icon" width="34" height="34" viewBox="0 0 100 100"
  aria-hidden="true">
  <rect width="100" height="100" rx="29" fill="var(--green)" />
  <path d={bookPages} fill="var(--primary-ink)" />
  <path d={bookRibbon} fill="var(--brand-ribbon)" />
</svg>

<style>
.brand-icon {
  flex-shrink: 0;
}
</style>
