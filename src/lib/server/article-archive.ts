import { archiveBlockedByMeta } from "./archive-directives.ts";
import { PublicDownloadError } from "./public-url.ts";

export function requireArchivableDocument(document: Document, url: string) {
  if (archiveBlockedByMeta(document)) {
    throw new PublicDownloadError(
      "publisher_archive_blocked",
      "The publisher asks reading services not to save this page.",
      new URL(url).hostname,
    );
  }
}
