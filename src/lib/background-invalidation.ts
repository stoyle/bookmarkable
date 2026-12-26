export function capturePolling(queue: {
  fetching: number;
  pending: number;
  paused: boolean;
}) {
  return queue.fetching > 0 || (!queue.paused && queue.pending > 0);
}

export function backgroundInvalidation(
  blocked: () => boolean,
  invalidate: (resources: ReadonlySet<string>) => void,
) {
  let pending = new Set<string>();
  function flush() {
    if (pending.size === 0 || blocked()) return;
    const resources = pending;
    pending = new Set();
    invalidate(resources);
  }
  return {
    request(...resources: string[]) {
      // SvelteKit passes parsed URLs to the invalidation predicate. Some
      // browsers serialize app:library as app://library/.
      for (const resource of resources) pending.add(new URL(resource).href);
      flush();
    },
    flush,
    clear() {
      pending.clear();
    },
  };
}
