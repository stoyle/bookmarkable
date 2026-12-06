const internalClient = import.meta.resolve("svelte/internal/client");
export const svelteClientUrl = new URL("../../index-client.js", internalClient);

export async function loadSvelteClient() {
  // Compiled client components need the browser initializer even under Node.
  // Import it after the test has installed its DOM globals.
  await import(new URL("../init-operations.js", internalClient).href);
  return import(svelteClientUrl.href);
}
