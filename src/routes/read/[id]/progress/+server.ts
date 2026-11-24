import { bookmarkId } from "#lib/bookmark-input.ts";
import { versionNumber } from "#lib/article-version.ts";
import { readerStyle } from "#lib/reader-style.ts";
import { libraryReturn, libraryView } from "#lib/library-url.ts";
import { liveProgressVersion, readingOffset } from "#lib/reading-progress.ts";
import { saveReadingProgress } from "#lib/server/reading-progress.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async ({ request, params, url }) => {
  if (request.headers.get("origin") !== url.origin) {
    return new Response(null, { status: 403 });
  }
  const id = bookmarkId.safeParse(params.id);
  const form = await request.formData().catch(() => null);
  const version = form?.get("version");
  const parsedVersion = version === String(liveProgressVersion)
    ? liveProgressVersion
    : versionNumber(typeof version === "string" ? version : null);
  const offset = readingOffset(form?.get("offset"));
  const layout = readerStyle(form?.get("layout") ?? "reader");
  const extentInput = form?.get("extent");
  const extent = readingOffset(extentInput);
  const observedInput = form?.get("observedAt");
  const observedAt = observedInput == null ? null : Number(observedInput);
  if (
    !id.success || parsedVersion === null || !layout || offset === null ||
    (parsedVersion === liveProgressVersion && layout !== "reader") ||
    (extentInput != null && (extent === null || offset > extent)) ||
    (observedAt !== null &&
      (!Number.isSafeInteger(observedAt) || observedAt <= 0))
  ) {
    return new Response(null, { status: 400 });
  }
  const from = new URL(libraryReturn(form?.get("from")), url);
  if (libraryView(from.searchParams.get("view")) !== "queue") {
    return new Response(null, { status: 204 });
  }
  // Limit the effect of a device clock that is ahead of the server.
  const serverTime = Date.now() * 1000;
  await saveReadingProgress(
    id.data,
    parsedVersion,
    offset,
    layout,
    extent,
    observedAt === null || observedAt > serverTime + 60_000_000
      ? null
      : observedAt,
  );
  return new Response(null, { status: 204 });
};
