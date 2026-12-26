export function deploymentMetadata(revision?: string, timestamp?: string) {
  let deployedAt: string | null = null;
  if (timestamp) {
    try {
      deployedAt = Temporal.Instant.from(timestamp).toString();
    } catch {
      // An invalid deployment timestamp is treated as missing metadata.
    }
  }
  return {
    deployedAt,
    revision:
      revision && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(revision)
        ? revision.toLowerCase()
        : null,
  };
}
