import { isReadingService } from "./robots.ts";
import type { ArchiveDirective } from "../publisher-capture-notice.ts";

const parameterized = new Set([
  "max-image-preview",
  "max-snippet",
  "max-video-preview",
  "unavailable_after",
]);

function archiveDirective(rules: string): ArchiveDirective | undefined {
  return rules
    .split(/[\s,]+/)
    .find(
      (rule): rule is ArchiveDirective =>
        rule === "noarchive" || rule === "nocache",
    );
}

export function archiveDirectiveInHeaders(rawHeaders: string[]) {
  for (let index = 0; index < rawHeaders.length; index += 2) {
    if (rawHeaders[index].toLowerCase() !== "x-robots-tag") continue;
    let applies = true;
    for (let directive of rawHeaders[index + 1].toLowerCase().split(",")) {
      const scoped = /^\s*([a-z_-]+|\*)\s*:\s*/.exec(directive);
      if (scoped && !parameterized.has(scoped[1])) {
        applies = isReadingService(scoped[1]) || scoped[1] === "*";
        directive = directive.slice(scoped[0].length);
      }
      const block = applies ? archiveDirective(directive) : undefined;
      if (block) return block;
    }
  }
}

export function archiveDirectiveInMeta(document: Document) {
  const tags = document.querySelectorAll("meta[name][content]");
  for (const tag of tags) {
    const name = tag.getAttribute("name")?.trim().toLowerCase();
    if (name !== "robots" && !isReadingService(name ?? "")) continue;
    const block = archiveDirective(
      (tag.getAttribute("content") ?? "").toLowerCase(),
    );
    if (block) return block;
  }
}
