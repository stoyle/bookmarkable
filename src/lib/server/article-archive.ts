import { hasSubscriptionRestriction } from "./subscription.ts";
import { archiveBlockCode } from "../publisher-capture-notice.ts";
import { archiveDirectiveInMeta } from "./archive-directives.ts";
import { PublicDownloadError } from "./public-url.ts";

// Never derive a stored label from the article body or a Reader fallback.
export function publicPageTitle(document: Document) {
  const head = document.head;
  const values = [
    head?.querySelector("title")?.textContent,
    head
      ?.querySelector('meta[property="og:title"], meta[name="og:title"]')
      ?.getAttribute("content"),
  ];
  for (const value of values) {
    const title = value?.replaceAll("\0", " ").replace(/\s+/g, " ").trim();
    if (title && title.toLowerCase() !== document.location.hostname) {
      return title.slice(0, 240).toWellFormed();
    }
  }
}

export class ArchiveRestrictionError extends PublicDownloadError {
  readonly bookmarkTitle?: string;

  constructor(code: string, hostname: string, title?: string) {
    super(
      code,
      "The publisher asks reading services not to save this page.",
      hostname,
    );
    this.bookmarkTitle = title;
  }
}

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
    throw new ArchiveRestrictionError(
      archiveBlockCode("meta", directive),
      new URL(url).hostname,
      publicPageTitle(document),
    );
  }
}
