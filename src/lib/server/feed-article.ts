import { PublicDownloadError } from "./public-url.ts";
import { issueExplanation } from "../library-health.ts";
import { publisherCaptureNotice } from "../publisher-capture-notice.ts";

export function feedArticleFailure(error: unknown, fallback: string) {
  if (!(error instanceof PublicDownloadError)) return { error: fallback };
  if (publisherCaptureNotice(error.code)) {
    return {
      error: issueExplanation(error.code),
      publisherRestriction: error.code,
    };
  }
  if (
    error.code === "publisher_no_transform" ||
    error.code === "article_memory_limit"
  ) {
    return { error: issueExplanation(error.code) };
  }
  if (error.verificationRequired) {
    return {
      error:
        "The publisher requires human verification. Open original to continue on the publisher’s site.",
    };
  }
  if (error.code === "http_403" || error.code === "http_429") {
    return {
      error:
        "The publisher blocked this request. You can still open the article on the publisher’s site.",
    };
  }
  return { error: fallback };
}
