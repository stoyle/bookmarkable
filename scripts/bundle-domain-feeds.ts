import { copyFile, mkdir, writeFile } from "node:fs/promises";
import {
  domainFeeds,
  downloadDomainFeed,
  feedRoot,
  parseDomainFeed,
} from "../src/lib/server/domain-feeds.ts";

const upstream = "https://raw.githubusercontent.com/hagezi/dns-blocklists/main";

export async function bundleSource(
  name: keyof typeof domainFeeds,
  download = downloadDomainFeed,
) {
  const primary = domainFeeds[name];
  const errors: unknown[] = [];
  for (const url of [primary, primary.replace(feedRoot, upstream)]) {
    try {
      const source = await download(url);
      if (parseDomainFeed(source).size < 1000) {
        throw new Error("Fewer than 1000 distinct domains.");
      }
      return source;
    } catch (error) {
      console.warn(`Failed to bundle ${name} from ${url}: ${error}`);
      errors.push(error);
    }
  }
  throw new AggregateError(errors, `No valid source for ${name}.`);
}

if (import.meta.main) {
  const directory = "build/domain-lists";
  await mkdir(directory, { recursive: true });
  await copyFile("scripts/HaGeZi-LICENSE.txt", `${directory}/LICENSE.txt`);
  for (const name of Object.keys(domainFeeds) as (keyof typeof domainFeeds)[]) {
    await writeFile(
      `${directory}/${name}.txt`,
      await bundleSource(name),
    );
  }
}
