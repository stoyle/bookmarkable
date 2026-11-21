import { archiveBlockCode } from "../publisher-capture-notice.ts";
import { archiveDirectiveInMeta } from "./archive-directives.ts";
import { PublicDownloadError } from "./public-url.ts";

export function requireArchivableDocument(document: Document, url: string) {
  const directive = archiveDirectiveInMeta(document);
  if (directive) {
    throw new PublicDownloadError(
      archiveBlockCode("meta", directive),
      "The publisher asks reading services not to save this page.",
      new URL(url).hostname,
    );
  }
}
