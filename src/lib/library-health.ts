export const healthViews = [
  { id: "gone", label: "Gone" },
  { id: "blocked", label: "Blocked" },
  { id: "timeout", label: "Timed out" },
  { id: "other", label: "Other capture issues" },
  { id: "duplicates", label: "Likely duplicates" },
] as const;

export type HealthView = typeof healthViews[number]["id"];
type CaptureIssue = Exclude<HealthView, "duplicates">;

export function captureIssue(code: string | null): CaptureIssue {
  if (code === "http_404" || code === "http_410") return "gone";
  if (
    code === "http_401" || code === "http_403" || code === "http_429" ||
    code === "http_451"
  ) {
    return "blocked";
  }
  return code === "timeout" ? "timeout" : "other";
}

export function issueLabel(code: string | null) {
  if (code && /^http_\d{3}$/.test(code)) return `HTTP ${code.slice(5)}`;
  switch (code) {
    case "timeout":
      return "Request timed out";
    case "interrupted":
      return "Capture interrupted";
    case "download_failed":
      return "Download failed";
    case "extraction_failed":
      return "No readable article found";
    case "unsupported_content":
      return "Unsupported content";
    case "nonpublic_address":
      return "Non-public address";
    default:
      return "No readable copy captured";
  }
}

export function duplicateKey(url: string) {
  // Keep meaningful parameters, query ordering and fragments. Only collapse
  // common tracking parameters when proposing links for manual review.
  const hashAt = url.indexOf("#");
  const base = hashAt < 0 ? url : url.slice(0, hashAt);
  const queryAt = base.indexOf("?");
  if (queryAt < 0) return url;
  const remaining = base.slice(queryAt + 1).split("&").filter((part) =>
    !/^(?:utm_[\w-]+|fbclid|gclid|msclkid)=/i.test(part)
  ).join("&");
  return base.slice(0, queryAt) + (remaining ? `?${remaining}` : "") +
    (hashAt < 0 ? "" : url.slice(hashAt));
}
