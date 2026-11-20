import {
  domainFeedLicense,
  domainFeeds,
  downloadDomainFeed,
  parseDomainFeed,
} from "../src/lib/server/domain-feeds.ts";

const directory = "build/domain-lists";
await Deno.mkdir(directory, { recursive: true });
for (const [name, url] of Object.entries(domainFeeds)) {
  const source = await downloadDomainFeed(url);
  if (parseDomainFeed(source).size < 1000) {
    throw new Error(`Incomplete ${name} feed.`);
  }
  await Deno.writeTextFile(`${directory}/${name}.txt`, source);
}
await Deno.writeTextFile(
  `${directory}/LICENSE.txt`,
  await downloadDomainFeed(domainFeedLicense, 128 * 1024),
);
