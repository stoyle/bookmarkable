import { bookmarkId } from "#lib/bookmark-input.ts";
import { versionNumber } from "#lib/article-version.ts";
import { readingOffset } from "#lib/reading-progress.ts";
import { saveReadingProgress } from "#lib/server/reading-progress.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async ({ request, params, url }) => {
  if (request.headers.get("origin") !== url.origin) {
    return new Response(null, { status: 403 });
  }
  const id = bookmarkId.safeParse(params.id);
  const form = await request.formData().catch(() => null);
  const version = form?.get("version");
  const parsedVersion = versionNumber(
    typeof version === "string" ? version : null,
  );
  const offset = readingOffset(form?.get("offset"));
  if (!id.success || !parsedVersion || offset === null) {
    return new Response(null, { status: 400 });
  }
  await saveReadingProgress(id.data, parsedVersion, offset);
  return new Response(null, { status: 204 });
};
