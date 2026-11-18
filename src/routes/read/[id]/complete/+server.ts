import { bookmarkId } from "#lib/bookmark-input.ts";
import { versionNumber } from "#lib/article-version.ts";
import { setRead } from "#lib/server/bookmarks.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async ({ request, params, url }) => {
  if (request.headers.get("origin") !== url.origin) {
    return new Response(null, { status: 403 });
  }
  const id = bookmarkId.safeParse(params.id);
  const form = await request.formData().catch(() => null);
  const value = form?.get("version");
  const version = versionNumber(typeof value === "string" ? value : null);
  if (!id.success || !version) return new Response(null, { status: 400 });

  const changed = await setRead(id.data, true, version);
  return new Response(null, { status: changed ? 204 : 409 });
};
