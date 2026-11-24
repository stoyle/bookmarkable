import { bookmarkId } from "./bookmark-input.ts";

export interface FeedHideDraft {
  name: string;
  terms: string;
  scope: string;
  titleOnly: boolean;
  expiresOn: string;
}

export function readFeedHideDraft(fields: FormData): FeedHideDraft {
  const value = (name: string, limit: number) => {
    const field = fields.get(name);
    return typeof field === "string" ? field.slice(0, limit) : "";
  };
  return {
    name: value("name", 101).trim(),
    terms: value("terms", 1801),
    scope: value("scope", 64),
    titleOnly: fields.get("titleOnly") === "1",
    expiresOn: value("expiresOn", 11),
  };
}

export function parseFeedHideDraft(draft: FeedHideDraft) {
  if (!draft.name || draft.name.length > 100 || draft.name.includes("\0")) {
    return { error: "Enter a rule name of up to 100 characters." } as const;
  }
  const terms = [
    ...new Set(
      draft.terms.split(/\r?\n/).map((term) => term.trim()).filter(Boolean),
    ),
  ];
  if (
    draft.terms.length > 1800 || !terms.length || terms.length > 12 ||
    terms.some((term) =>
      term.length > 120 || term.includes("\0") ||
      !/[\p{L}\p{N}]/u.test(term.normalize("NFKC"))
    )
  ) {
    return {
      error: "Enter 1 to 12 words or phrases, up to 120 characters each.",
    } as const;
  }
  const [scope, rawId, extra] = draft.scope.split(":");
  const scopeId = bookmarkId.safeParse(rawId).data;
  if (
    extra !== undefined || (draft.scope !== "all" &&
      (!scopeId || (scope !== "feed" && scope !== "folder")))
  ) {
    return { error: "Choose where this rule applies." } as const;
  }
  if (draft.expiresOn) {
    try {
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(draft.expiresOn) ||
        draft.expiresOn.startsWith("0000") || draft.expiresOn > "9998-12-31"
      ) throw new Error();
      Temporal.PlainDate.from(draft.expiresOn);
    } catch {
      return { error: "Choose a valid expiration date." } as const;
    }
  }
  return {
    terms,
    feed: scope === "feed" ? scopeId ?? null : null,
    folder: scope === "folder" ? scopeId ?? null : null,
  } as const;
}
