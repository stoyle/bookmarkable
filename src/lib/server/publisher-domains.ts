import { readFile } from "node:fs/promises";
import { env } from "node:process";
import {
  domainFeeds,
  downloadDomainFeed,
  normalizeHostname,
  parseDomainFeed,
} from "./domain-feeds.ts";

type Feed = keyof typeof domainFeeds;
type Block = "threat_domain" | "tracker_domain" | "publisher_opt_out";

export interface PublisherDomainPolicy {
  key: string;
  fetchAllowed: boolean;
  block(hostname: string, asset: boolean): Block | null;
}

function matches(domains: ReadonlySet<string>, hostname: string) {
  let suffix = hostname;
  for (;;) {
    if (domains.has(suffix)) return true;
    const dot = suffix.indexOf(".");
    if (dot < 0) return false;
    suffix = suffix.slice(dot + 1);
  }
}

export function domainPolicy(
  trackers: ReadonlySet<string>,
  threats: ReadonlySet<string>,
  allowlist: ReadonlySet<string>,
  filterTrackers: boolean,
  key: string,
  fetchAllowed = true,
  publisherOptOuts: ReadonlySet<string> = new Set(),
): PublisherDomainPolicy {
  return {
    key,
    fetchAllowed,
    block(input, asset) {
      const host = normalizeHostname(input);
      if (matches(publisherOptOuts, host)) return "publisher_opt_out";
      if (allowlist.has(host)) return null;
      if (matches(threats, host)) return "threat_domain";
      if (asset && filterTrackers && matches(trackers, host)) {
        return "tracker_domain";
      }
      return null;
    },
  };
}

const lists: Record<Feed, ReadonlySet<string>> = {
  trackers: new Set(),
  threats: new Set(),
};
const allowlist = parseDomainFeed(
  (env.PUBLISHER_DOMAIN_ALLOWLIST ?? "").replaceAll(",", "\n"),
);
const publisherOptOuts = parseDomainFeed(
  (env.PUBLISHER_CAPTURE_DENYLIST ?? "").replaceAll(",", "\n"),
);
let revision = 0;
let requireThreatFeed = false;

export function publisherDomainPolicy(filterTrackers = true) {
  return domainPolicy(
    lists.trackers,
    lists.threats,
    allowlist,
    filterTrackers,
    `${revision}:${filterTrackers}`,
    !requireThreatFeed || lists.threats.size > 0,
    publisherOptOuts,
  );
}

function update(feed: Feed, source: string) {
  const domains = parseDomainFeed(source);
  if (domains.size < 1000) throw new Error("Incomplete domain feed.");
  lists[feed] = domains;
  revision++;
}

export async function refreshPublisherDomains() {
  // Refresh separately so an unavailable source cannot erase either last good list.
  await Promise.all(
    (["threats", "trackers"] as const).map(async (feed) => {
      try {
        update(feed, await downloadDomainFeed(domainFeeds[feed]));
      } catch {
        console.warn(`Publisher domain feed unavailable: ${feed}`);
      }
    }),
  );
}

export async function loadPublisherDomains(
  requireThreats: boolean,
  read: (path: string) => Promise<string> = (path) => readFile(path, "utf8"),
) {
  requireThreatFeed = requireThreats;
  for (const feed of ["threats", "trackers"] as const) {
    try {
      update(feed, await read(`build/domain-lists/${feed}.txt`));
    } catch {
      if (requireThreats) {
        console.warn(
          `Bundled publisher domain list missing or invalid: ${feed}`,
        );
      }
    }
  }
}
