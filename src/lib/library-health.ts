export const healthViews = [
  { id: "gone", label: "Gone" },
  { id: "blocked", label: "Blocked" },
  { id: "timeout", label: "Timed out" },
  { id: "other", label: "Other capture issues" },
  { id: "duplicates", label: "Likely duplicates" },
] as const;

export type HealthView = typeof healthViews[number]["id"];
type CaptureIssue = Exclude<HealthView, "duplicates">;

export const goneCaptureCodes = ["http_404", "http_410"];
export const timeoutCaptureCodes = ["timeout", "http_408", "http_504"];
const publisherCaptureCodes = new Set([
  "publisher_opt_out",
  "robots_disallowed",
  "publisher_archive_blocked",
]);

export function publisherBlockedCapture(code: string) {
  return publisherCaptureCodes.has(code);
}

export function captureIssue(code: string | null): CaptureIssue {
  if (code && goneCaptureCodes.includes(code)) return "gone";
  if (
    (code !== null && publisherBlockedCapture(code)) ||
    code === "threat_domain" ||
    code === "http_401" || code === "http_403" || code === "http_429" ||
    code === "http_451"
  ) {
    return "blocked";
  }
  return code && timeoutCaptureCodes.includes(code) ? "timeout" : "other";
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
    case "unsupported_address":
      return "Unsupported address";
    case "too_many_redirects":
      return "Too many redirects";
    case "unsupported_encoding":
      return "Unsupported compression";
    case "content_too_large":
      return "Page too large";
    case "storage_limit":
      return "Saved article storage is full";
    case "threat_domain":
      return "Blocked by the threat list";
    case "publisher_opt_out":
      return "Publisher opted out";
    case "robots_disallowed":
      return "Blocked by the publisher’s robots.txt";
    case "robots_unavailable":
      return "Publisher’s robots.txt unavailable";
    case "publisher_archive_blocked":
      return "Publisher disallows saved copies";
    case "threat_feed_unavailable":
      return "Threat list unavailable";
    default:
      return "No readable copy captured";
  }
}

const explanations: Record<string, string> = {
  http_401: "The publisher requires you to sign in.",
  http_403:
    "The publisher refused the request. You may still be able to open the page in your browser.",
  http_404:
    "The publisher could not find this page. It may have moved or been deleted.",
  http_408:
    "The publisher timed out while handling the request. A retry may succeed.",
  http_410: "The publisher says this page has been removed.",
  http_429: "The publisher is limiting requests. Try again later.",
  http_451:
    "The publisher reports that the page is unavailable for legal reasons.",
  http_502:
    "The publisher's gateway received an invalid response. Try again later.",
  http_503:
    "The publisher reported a server error because its service is temporarily unavailable. Try again later.",
  http_504:
    "The publisher's gateway timed out waiting for a response. A retry may succeed.",
  timeout: "The page took too long to download. A retry may succeed.",
  interrupted: "The capture stopped before it could finish. You can retry it.",
  download_failed:
    "Bookmarkable could not complete the connection or download. Try opening the original or retrying later.",
  extraction_failed:
    "The page downloaded, but Bookmarkable could not find readable article text. This can happen with JavaScript-only pages or sign-in screens.",
  unsupported_content:
    "The publisher returned a response Bookmarkable could not read as a web page. This can include PDFs, media files, or older captures that exceeded the size limit.",
  nonpublic_address:
    "The link or a redirect points to a private network address. Bookmarkable captures publicly reachable pages.",
  unsupported_address:
    "The link or a redirect uses an unsupported URL scheme, port, or embedded credentials.",
  too_many_redirects:
    "The publisher sent too many redirects. Try saving the destination URL from your browser.",
  unsupported_encoding:
    "The publisher compressed the response in a format Bookmarkable does not support.",
  content_too_large:
    "The page exceeded the capture size limit. You can still open the link directly.",
  storage_limit:
    "Your saved articles use the available storage. Delete an older version or empty Trash, then retry. Any existing copy is still available.",
  threat_domain:
    "A domain on the capture path appeared on the malware and phishing list. The bookmark remains available. Ask the operator to review the domain if you believe it was listed by mistake.",
  threat_feed_unavailable:
    "Server downloads are paused until Bookmarkable can load the threat list. Your bookmark and any old copies stay available.",
  publisher_opt_out: "This publisher has opted out of Bookmarkable downloads.",
  robots_disallowed:
    "The publisher’s robots.txt blocks Bookmarkable from downloading this page.",
  robots_unavailable:
    "Bookmarkable could not check the publisher’s robots.txt. A retry may succeed.",
  publisher_archive_blocked:
    "The publisher asks reading services not to save a copy of this page.",
};

export function issueExplanation(code: string | null) {
  if (code && Object.hasOwn(explanations, code)) return explanations[code];
  if (code && /^http_5\d{2}$/.test(code)) {
    return "The publisher reported a server error. Try again later.";
  }
  if (code && /^http_\d{3}$/.test(code)) {
    return "The publisher returned this HTTP status during capture.";
  }
  return "No specific reason was recorded for this capture. You can retry or open the original.";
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
