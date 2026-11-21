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
  directive?: ArchiveDirective | "Disallow";
}

const notices: Record<string, PublisherNotice> = {
  publisher_opt_out: {
    title: "Publisher opted out",
    detail: "This domain is on Bookmarkable’s publisher opt-out list.",
  },
  robots_disallowed: {
    title: "Publisher blocks downloads",
    detail: "rule in robots.txt",
    directive: "Disallow",
  },
  robots_unavailable: {
    title: "Publisher rules unavailable",
    detail: "Bookmarkable couldn’t check robots.txt. A retry may succeed.",
  },
  publisher_archive_blocked: {
    title: "Publisher blocks saved copies",
    detail:
      "The publisher set an archive restriction. The original capture log did not record the exact directive.",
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
    title: "Publisher blocks saved copies",
    detail: source === "header"
      ? "directive in the X-Robots-Tag HTTP header"
      : "directive in an HTML robots meta tag",
    directive: directive as ArchiveDirective,
  };
}
