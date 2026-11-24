import { bookmarkId } from "./bookmark-input.ts";

export interface FeedHideDraft {
  name: string;
  terms: string;
  scope: string;
  titleOnly: boolean;
  expiresOn: string;
  boolean?: boolean;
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
    boolean: fields.get("boolean") === "1",
  };
}

export function parseFeedHideDraft(draft: FeedHideDraft) {
  if (!draft.name || draft.name.length > 100 || draft.name.includes("\0")) {
    return { error: "Enter a rule name of up to 100 characters." } as const;
  }
  if (draft.terms.length > 1800) {
    return { error: "Keep the rule under 1800 characters." } as const;
  }
  const expression = draft.boolean ? parseExpression(draft.terms) : null;
  if (draft.boolean && !expression) {
    return {
      error:
        "Check the AND, OR, parentheses, and quotation marks in this expression.",
    } as const;
  }
  const terms = expression?.terms ??
    [
      ...new Set(
        draft.terms.split(/\r?\n/).map((term) => term.trim()).filter(Boolean),
      ),
    ];
  if (
    !terms.length || terms.length > 12 ||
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
    logic: expression?.logic ?? null,
    feed: scope === "feed" ? scopeId ?? null : null,
    folder: scope === "folder" ? scopeId ?? null : null,
  } as const;
}

// Positive numbers refer to terms. Negative numbers apply AND or OR to the
// previous two expressions. PostgreSQL turns the program into a tsquery.
function parseExpression(source: string) {
  const parts = source.split(
    /("[^"\r\n]*"|[()"\r\n]|(?<![\p{L}\p{N}_])(?:AND|OR)(?![\p{L}\p{N}_]))/u,
  ).map(
    (part) => {
      return part === "\r" || part === "\n" ? "\n" : part.trim();
    },
  ).filter(Boolean);
  if (parts.length > 96) return null;
  const startsGroup = (part: string) => ![")", "AND", "OR", '"'].includes(part);
  const tokens: string[] = [];
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index];
    if (part !== "\n") {
      tokens.push(part);
      continue;
    }
    while (parts[index + 1] === "\n") index++;
    const before = tokens.at(-1);
    const after = parts[index + 1];
    if (
      before && !["(", "AND", "OR"].includes(before) && after &&
      startsGroup(after)
    ) {
      tokens.push("OR");
    }
  }

  const terms: string[] = [];
  const logic: number[] = [];
  let cursor = 0;
  function atom(): boolean {
    const token = tokens[cursor++];
    if (!token || !startsGroup(token)) return false;
    if (token === "(") return or() && tokens[cursor++] === ")";
    const term = token.startsWith('"') ? token.slice(1, -1).trim() : token;
    if (!term) return false;
    let index = terms.indexOf(term);
    if (index < 0) index = terms.push(term) - 1;
    logic.push(index + 1);
    return true;
  }
  function and(): boolean {
    if (!atom()) return false;
    while (tokens[cursor] === "AND") {
      cursor++;
      if (!atom()) return false;
      logic.push(-1);
    }
    return true;
  }
  function or(): boolean {
    if (!and()) return false;
    while (tokens[cursor] === "OR") {
      cursor++;
      if (!and()) return false;
      logic.push(-2);
    }
    return true;
  }
  return or() && cursor === tokens.length ? { terms, logic } : null;
}
