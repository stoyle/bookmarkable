import { PublicDownloadError } from "./public-url.ts";
import {
  issueExplanation,
  publisherBlockedCapture,
} from "../library-health.ts";

export function feedArticleFailure(error: unknown, fallback: string) {
  if (!(error instanceof PublicDownloadError)) return fallback;
  if (
    publisherBlockedCapture(error.code) || error.code === "robots_unavailable"
  ) {
    return issueExplanation(error.code);
  }
  if (error.verificationRequired) {
    return "The publisher requires human verification. Open original to continue on the publisher’s site.";
  }
  if (error.code === "http_403" || error.code === "http_429") {
    return "The publisher blocked this request. You can still open the article on the publisher’s site.";
  }
  return fallback;
}
