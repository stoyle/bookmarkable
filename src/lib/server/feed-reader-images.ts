import { randomUUID } from "node:crypto";

const manifests = new Map<
  string,
  {
    account: string;
    item: string;
    sources: (string | null)[];
    expires: number;
  }
>();

export function registerFeedImages(
  account: string,
  item: string,
  sources: (string | null)[],
) {
  const now = Date.now();
  for (const [token, manifest] of manifests) {
    if (manifest.expires <= now || manifests.size >= 16) {
      manifests.delete(token);
    }
  }
  const token = randomUUID();
  manifests.set(token, {
    account,
    item,
    sources: sources.map((source) =>
      source && source.length <= 4096 ? source : null,
    ),
    expires: now + 30 * 60_000,
  });
  return token;
}

export function feedReaderImage(
  account: string,
  item: string,
  token: string,
  index: number,
) {
  const manifest = manifests.get(token);
  if (
    !manifest ||
    manifest.account !== account ||
    manifest.item !== item ||
    manifest.expires <= Date.now()
  )
    return null;
  return manifest.sources[index] ?? null;
}
