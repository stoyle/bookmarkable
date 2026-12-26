import { publisherCaptureNotice } from "./publisher-capture-notice.ts";

export const healthViews = [
  { id: "gone", label: "Gone" },
  { id: "blocked", label: "Blocked" },
  { id: "timeout", label: "Timed out" },
  { id: "other", label: "Other capture issues" },
  { id: "duplicates", label: "Likely duplicates" },
] as const;

export type HealthView = (typeof healthViews)[number]["id"];
type CaptureIssue = Exclude<HealthView, "duplicates">;

export const goneCaptureCodes = ["http_404", "http_410"];
export const timeoutCaptureCodes = ["timeout", "http_408", "http_504"];
export function captureIssue(code: string | null): CaptureIssue {
  if (code && goneCaptureCodes.includes(code)) return "gone";
  if (
    (code !== "robots_unavailable" && publisherCaptureNotice(code)) ||
    code === "threat_domain" ||
    code === "http_401" ||
    code === "http_403" ||
    code === "http_429" ||
    code === "http_451"
  ) {
    return "blocked";
  }
  return code && timeoutCaptureCodes.includes(code) ? "timeout" : "other";
}

export function issueLabel(code: string | null) {
  const notice = publisherCaptureNotice(code);
  if (notice) return notice.title;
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
    case "pdf_no_text":
      return "No selectable PDF text";
    case "pdf_too_long":
      return "PDF exceeds the reading limit";
    case "pdf_unreadable":
      return "Unreadable PDF";
    case "nonpublic_address":
      return "Non-public address";
    case "unsupported_address":
      return "Unsupported address";
    case "too_many_redirects":
      return "Too many redirects";
    case "unsupported_encoding":
      return "Unsupported compression";
    case "article_memory_limit":
      return "Page exceeded the processing limit";
    case "content_too_large":
      return "Page too large";
    case "storage_limit":
      return "Saved article storage is full";
    case "threat_domain":
      return "Blocked by the threat list";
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
  timeout: "Downloading or preparing the page took too long. Try again.",
  interrupted: "The capture stopped before it could finish. You can retry it.",
  download_failed:
    "Bookmarkable could not complete the connection or download. Try opening the original or retrying later.",
  extraction_failed:
    "The page downloaded, but Bookmarkable could not find readable article text. This can happen with JavaScript-only pages or sign-in screens.",
  unsupported_content:
    "The publisher returned a format Bookmarkable could not read.",
  pdf_no_text:
    "The PDF has no selectable text. Open the original to view scanned pages.",
  pdf_too_long:
    "Bookmarkable can extract up to 100 pages and 180,000 characters from a PDF. Open the original to read the full document.",
  pdf_unreadable:
    "Bookmarkable could not read the PDF. It may be damaged or password-protected.",
  nonpublic_address:
    "The link or a redirect points to a private network address. Bookmarkable captures publicly reachable pages.",
  unsupported_address:
    "The link or a redirect uses an unsupported URL scheme, port, or embedded credentials.",
  too_many_redirects:
    "The publisher sent too many redirects. Try saving the destination URL from your browser.",
  unsupported_encoding:
    "The publisher compressed the response in a format Bookmarkable does not support.",
  article_memory_limit:
    "This page exceeded Bookmarkable’s processing limit. You can still open the original.",
  content_too_large:
    "The page exceeded the capture size limit. You can still open the link directly.",
  publisher_no_transform:
    "The publisher asks services to display this page in its original form. Open the original to read it.",
  storage_limit:
    "Your saved articles use the available storage. Delete an older version or empty Trash, then retry. Any existing copy is still available.",
  threat_domain:
    "A domain on the capture path appeared on the malware and phishing list. The bookmark remains available. Ask the operator to review the domain if you believe it was listed by mistake.",
  threat_feed_unavailable:
    "Server downloads are paused until Bookmarkable can load the threat list. Your bookmark and any old copies stay available.",
};

export function issueExplanation(code: string | null) {
  const notice = publisherCaptureNotice(code);
  if (notice) return notice.detail;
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
  const remaining = base
    .slice(queryAt + 1)
    .split("&")
    .filter((part) => !/^(?:utm_[\w-]+|fbclid|gclid|msclkid)=/i.test(part))
    .join("&");
  return (
    base.slice(0, queryAt) +
    (remaining ? `?${remaining}` : "") +
    (hashAt < 0 ? "" : url.slice(hashAt))
  );
}
