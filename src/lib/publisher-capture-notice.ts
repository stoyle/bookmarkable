export type ArchiveDirective = "noarchive" | "nocache";
type ArchiveSource = "header" | "meta";

export function archiveBlockCode(
  source: ArchiveSource,
  directive: ArchiveDirective,
) {
  return `publisher_archive_${source}_${directive}`;
}

export interface PublisherNotice {
  title: string;
  detail: string;
  technical?: {
    directive?: ArchiveDirective | "Disallow" | "no-store";
    source: string;
  };
}

const notices: Record<string, PublisherNotice> = {
  publisher_no_transform: {
    title: "Read on the publisher’s site",
    detail:
      "The publisher asks services to display this page in its original form. Open the original to read it.",
  },
  publisher_subscription: {
    title: "Read on the publisher’s site",
    detail:
      "The publisher restricts access to some or all of this article. Open the original to read it.",
    technical: { source: "Publisher metadata (isAccessibleForFree)" },
  },
  copy_blocked: {
    title: "Private copies disabled",
    detail: "An administrator has disabled private copies for this address.",
  },
  publisher_opt_out: {
    title: "Reading copy unavailable",
    detail: "The publisher has opted out of reading copies for this site.",
  },
  robots_disallowed: {
    title: "Reading copy unavailable",
    detail: "The publisher blocks Bookmarkable from downloading this page.",
    technical: { directive: "Disallow", source: "Rule in robots.txt" },
  },
  robots_unavailable: {
    title: "Publisher rules unavailable",
    detail:
      "Bookmarkable couldn’t check whether the publisher allows reading copies. Try again later.",
    technical: { source: "The publisher’s robots.txt could not be checked." },
  },
  publisher_archive_no_store: {
    title: "Earlier capture skipped",
    detail:
      "An earlier capture skipped this article because of its HTTP cache settings. Refresh the article to try saving it again.",
    technical: { directive: "no-store", source: "Cache-Control HTTP header" },
  },
  publisher_archive_blocked: {
    title: "Reading copy unavailable",
    detail:
      "The publisher asks reading services to avoid saving a copy of this article.",
    technical: {
      source: "The original capture did not record the exact directive.",
    },
  },
};

export function publisherCaptureNotice(
  code: string | null | undefined,
): PublisherNotice | undefined {
  if (!code) return;
  if (Object.hasOwn(notices, code)) return notices[code];
  const match = /^publisher_archive_(header|meta)_(noarchive|nocache)$/.exec(
    code,
  );
  if (!match) return;
  const [, source, directive] = match;
  return {
    title: "Reading copy unavailable",
    detail:
      "The publisher asks reading services to avoid saving a copy of this article.",
    technical: {
      directive: directive as ArchiveDirective,
      source:
        source === "header"
          ? "X-Robots-Tag HTTP header"
          : "HTML robots meta tag",
    },
  };
}

export function canRetryLiveArticle(restriction?: string) {
  return !restriction || restriction === "robots_unavailable";
}

export function allowsLiveArticle(code: string | null | undefined) {
  return (
    code === "publisher_archive_blocked" ||
    code === "publisher_archive_no_store" ||
    /^publisher_archive_(header|meta)_(noarchive|nocache)$/.test(code ?? "")
  );
}

export function publisherLiveNotice(code: string | null | undefined) {
  const notice = allowsLiveArticle(code)
    ? publisherCaptureNotice(code)
    : undefined;
  if (notice) return { ...notice, title: "Reading live from the publisher" };
}
