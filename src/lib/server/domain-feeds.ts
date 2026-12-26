export const feedRoot =
  "https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest";
export const domainFeeds = {
  trackers: `${feedRoot}/wildcard/light-onlydomains.txt`,
  threats: `${feedRoot}/wildcard/tif.mini-onlydomains.txt`,
};

export function normalizeHostname(input: string) {
  return input.trim().toLowerCase().replace(/\.+$/, "");
}

export function parseDomainFeed(text: string) {
  const domains = new Set<string>();
  for (const line of text.split("\n")) {
    const domain = normalizeHostname(line);
    if (
      domain.length <= 253 &&
      /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*$/.test(
        domain,
      )
    )
      domains.add(domain);
  }
  return domains;
}

export async function downloadDomainFeed(
  url: string,
  limit = 16 * 1024 * 1024,
) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error(
      `Domain feed unavailable at ${url} (HTTP ${response.status}).`,
    );
  }
  const reader = response.body.getReader();
  try {
    const decoder = new TextDecoder();
    let bytes = 0;
    let text = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.length;
      if (bytes > limit) {
        await reader.cancel();
        throw new Error("Domain feed exceeded its size limit.");
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}
