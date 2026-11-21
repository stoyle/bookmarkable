import { crawlerName } from "./robots.ts";

const crawler = crawlerName.toLowerCase();
const parameterized = new Set([
  "max-image-preview",
  "max-snippet",
  "max-video-preview",
  "unavailable_after",
]);

function disallowsArchive(rules: string) {
  return rules.split(/[\s,]+/).some((rule) =>
    rule === "noarchive" || rule === "nocache"
  );
}

export function archiveBlockedByHeaders(rawHeaders: string[]) {
  for (let index = 0; index < rawHeaders.length; index += 2) {
    if (rawHeaders[index].toLowerCase() !== "x-robots-tag") continue;
    let applies = true;
    for (let directive of rawHeaders[index + 1].toLowerCase().split(",")) {
      const scoped = /^\s*([a-z_-]+|\*)\s*:\s*/.exec(directive);
      if (scoped && !parameterized.has(scoped[1])) {
        applies = scoped[1] === crawler || scoped[1] === "*";
        directive = directive.slice(scoped[0].length);
      }
      if (applies && disallowsArchive(directive)) return true;
    }
  }
  return false;
}

export function archiveBlockedByMeta(document: Document) {
  const tags = document.head?.querySelectorAll("meta[name][content]") ?? [];
  return Array.from(tags).some((tag) => {
    const name = tag.getAttribute("name")?.trim().toLowerCase();
    return (name === "robots" || name === crawler) &&
      disallowsArchive(tag.getAttribute("content")!.toLowerCase());
  });
}
