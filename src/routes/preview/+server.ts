import { json } from "@sveltejs/kit";
import { issueExplanation } from "#lib/library-health.ts";
import { publisherCaptureNotice } from "#lib/publisher-capture-notice.ts";
import { saveInput } from "#lib/bookmark-input.ts";
import {
  preferredReaderAssets,
  preferredTrackerFiltering,
} from "#lib/server/reader-assets.ts";
import { publisherDomainPolicy } from "#lib/server/publisher-domains.ts";
import { ArchiveRestrictionError } from "#lib/server/article-archive.ts";
import { fetchLinkPreview } from "#lib/server/link-preview.ts";
import {
  fetchPublicRaster,
  PublicDownloadError,
} from "#lib/server/public-url.ts";
import { requestSlots } from "#lib/server/request-slots.ts";
import type { RequestHandler } from "./$types";

const previewSlot = requestSlots(3);

export const POST: RequestHandler = async ({
  request,
  url,
  cookies,
  locals,
}) => {
  if (!locals.account) {
    return json({ error: "Sign in to Bookmarkable." }, { status: 401 });
  }
  if (request.headers.get("origin") !== url.origin) {
    return json(
      { error: "This preview request must come from Bookmarkable." },
      { status: 403 },
    );
  }
  const release = previewSlot(locals.account.id);
  if (!release) {
    return json(
      { error: "Link previews are busy. Try again shortly." },
      {
        status: 429,
        headers: { "Retry-After": "2" },
      },
    );
  }
  try {
    const form = await request.formData().catch(() => null);
    const result = saveInput.safeParse({ url: form?.get("url") });
    if (!result.success) {
      return json({ error: result.error.issues[0].message }, { status: 400 });
    }
    const signal = AbortSignal.any([
      request.signal,
      AbortSignal.timeout(15_000),
    ]);
    const preview = await fetchLinkPreview(result.data.url, signal);
    const raster =
      preview.thumbnailUrl && preferredReaderAssets(cookies) !== "private"
        ? await fetchPublicRaster(
            preview.thumbnailUrl,
            384 * 1024,
            signal,
            publisherDomainPolicy(preferredTrackerFiltering(cookies)),
          ).catch(() => null)
        : null;
    return json({
      preview: {
        ...preview,
        thumbnailUrl: raster
          ? `data:${raster.type};base64,${raster.source.toString("base64")}`
          : null,
      },
    });
  } catch (error) {
    if (
      error instanceof PublicDownloadError &&
      publisherCaptureNotice(error.code)
    ) {
      return json(
        {
          error: `${issueExplanation(error.code)} You can still save the link.`,
          publisherRestriction: error.code,
          preview:
            error instanceof ArchiveRestrictionError && error.bookmarkTitle
              ? {
                  domain: error.hostname,
                  title: error.bookmarkTitle,
                  description: "",
                  thumbnailUrl: null,
                }
              : undefined,
        },
        { status: error.code === "robots_unavailable" ? 503 : 422 },
      );
    }
    if (
      error instanceof PublicDownloadError &&
      error.code === "threat_feed_unavailable"
    ) {
      return json(
        {
          error:
            "Previews are paused while the threat list is unavailable. You can still save the link.",
        },
        { status: 503 },
      );
    }
    if (
      error instanceof PublicDownloadError &&
      error.code === "threat_domain"
    ) {
      return json(
        {
          error: `The threat list blocked ${error.hostname}. You can still save the link.`,
        },
        { status: 422 },
      );
    }
    return json(
      { error: "A preview is unavailable. You can still save the link." },
      { status: 422 },
    );
  } finally {
    release();
  }
};
