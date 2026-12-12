import { hasSubscriptionRestriction } from "./subscription.ts";
import { archiveBlockCode } from "../publisher-capture-notice.ts";
import { archiveDirectiveInMeta } from "./archive-directives.ts";
import { PublicDownloadError } from "./public-url.ts";

export function requireReadableDocument(
  document: Document,
  url: string,
  live = false,
) {
  if (hasSubscriptionRestriction(document)) {
    throw new PublicDownloadError(
      "publisher_subscription",
      "The publisher marks some or all of this page as restricted.",
      new URL(url).hostname,
    );
  }
  if (live) return;
  const directive = archiveDirectiveInMeta(document);
  if (directive) {
    throw new PublicDownloadError(
      archiveBlockCode("meta", directive),
      "The publisher asks reading services not to save this page.",
      new URL(url).hostname,
    );
  }
}
