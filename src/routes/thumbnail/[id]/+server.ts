import { bookmarkId } from "#lib/bookmark-input.ts";
import { privateReaderCookie } from "#lib/reader-style.ts";
import { findThumbnailUrl } from "#lib/server/bookmarks.ts";
import { fetchPublicRaster } from "#lib/server/public-url.ts";
import type { RequestHandler } from "./$types";

const thumbnails = new Map<
  string,
  { expires: number; image: ReturnType<typeof fetchPublicRaster> }
>();
const cacheSize = 32;

function readThumbnail(url: string) {
  const now = Date.now();
  const cached = thumbnails.get(url);
  if (cached && cached.expires > now) return cached.image;
  thumbnails.delete(url);
  if (thumbnails.size >= cacheSize) {
    const first = thumbnails.keys().next().value;
    if (first !== undefined) thumbnails.delete(first);
  }
  const image = fetchPublicRaster(url, 1024 * 1024);
  thumbnails.set(url, { image, expires: now + 5 * 60_000 });
  void image.catch(() => {
    const entry = thumbnails.get(url);
    if (entry?.image === image) entry.expires = now + 30_000;
  });
  return image;
}

export const GET: RequestHandler = async ({ params, request, cookies }) => {
  const site = request.headers.get("sec-fetch-site");
  if (
    cookies.get(privateReaderCookie) === "on" ||
    (site && site !== "same-origin" && site !== "none")
  ) {
    return new Response(null, { status: 404 });
  }
  const id = bookmarkId.safeParse(params.id);
  if (!id.success) return new Response(null, { status: 404 });
  const url = await findThumbnailUrl(id.data);
  if (url) {
    try {
      const { source, type } = await readThumbnail(url);
      return new Response(new Uint8Array(source), {
        headers: {
          "Content-Type": type,
          "Cross-Origin-Resource-Policy": "same-origin",
        },
      });
    } catch {
      // A failed source uses the library's thumbnail placeholder.
    }
  }
  return new Response(null, { status: 404 });
};
