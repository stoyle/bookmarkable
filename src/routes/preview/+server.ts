import { json } from "@sveltejs/kit";
import { saveInput } from "#lib/bookmark-input.ts";
import { preferredReaderAssets } from "#lib/server/reader-assets.ts";
import { readLinkPreview } from "#lib/server/link-preview.ts";
import { fetchPublicPage, fetchPublicRaster } from "#lib/server/public-url.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async ({ request, url, cookies }) => {
  if (request.headers.get("origin") !== url.origin) {
    return json(
      { error: "This preview request must come from Bookmarkable." },
      { status: 403 },
    );
  }
  const form = await request.formData().catch(() => null);
  const result = saveInput.safeParse({ url: form?.get("url") });
  if (!result.success) {
    return json({ error: result.error.issues[0].message }, { status: 400 });
  }
  try {
    const preview = readLinkPreview(
      await fetchPublicPage(result.data.url, request.signal),
    );
    const raster =
      preview.thumbnailUrl && preferredReaderAssets(cookies) !== "private"
        ? await fetchPublicRaster(
          preview.thumbnailUrl,
          384 * 1024,
          request.signal,
        )
          .catch(() => null)
        : null;
    return json({
      preview: {
        ...preview,
        thumbnailUrl: raster
          ? `data:${raster.type};base64,${raster.source.toString("base64")}`
          : null,
      },
    });
  } catch {
    return json(
      { error: "A preview is unavailable. You can still save the link." },
      { status: 422 },
    );
  }
};
