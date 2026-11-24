import type { SubmitFunction } from "$app/forms";
import { SvelteSet } from "svelte/reactivity";

export function listAction(field: string) {
  const pending = new SvelteSet<string>();
  const submit: SubmitFunction = ({ formData, cancel }) => {
    const id = formData.get(field);
    if (typeof id !== "string" || pending.has(id)) return cancel();
    pending.add(id);
    return async ({ update }) => {
      try {
        await update();
      } finally {
        pending.delete(id);
      }
    };
  };
  return { pending, submit };
}
