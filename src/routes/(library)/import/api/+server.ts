import {
  bookmarkCapMessage,
  isBookmarkCapError,
  remainingBookmarkCapacity,
} from "#lib/server/bookmark-cap.ts";
import { importMaxBytes, importSizeError } from "#lib/import-file.ts";
import { captureNext } from "#lib/server/capture.ts";
import { ImportFileError, parseImportFile } from "#lib/server/import-file.ts";
import {
  findImportDuplicates,
  importBookmarks,
} from "#lib/server/library-import.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async ({ locals, request, url }) => {
  if (request.headers.get("origin") !== url.origin) {
    return Response.json({ error: "Open Bookmarkable to import bookmarks." }, {
      status: 403,
    });
  }
  const operation = url.searchParams.get("operation");
  if (operation !== "preview" && operation !== "import") {
    return Response.json({ error: "Choose an import operation." }, {
      status: 400,
    });
  }

  const source = await readImport(request);
  if (source === null) {
    return Response.json({ error: importSizeError }, { status: 413 });
  }

  try {
    const { bookmarks, ...summary } = parseImportFile(
      source,
      url.searchParams.get("unread") === "1",
    );
    if (operation === "import") {
      const added = await importBookmarks(bookmarks);
      if (added > 0) void captureNext();
      return Response.json({
        ...summary,
        added,
        existing: bookmarks.length - added,
      });
    }

    const [existing, remaining] = await Promise.all([
      findImportDuplicates(bookmarks),
      locals.account?.role === "admin" ? null : remainingBookmarkCapacity(),
    ]);
    const newBookmarks = bookmarks.filter(({ url }) => !existing.has(url));
    return Response.json({
      ...summary,
      added: newBookmarks.length,
      existing: bookmarks.length - newBookmarks.length,
      remaining,
      unread: newBookmarks.filter(({ unread }) => unread).length,
      sample: newBookmarks.slice(0, 5).map(({ url, title }) => ({
        url,
        title,
      })),
    });
  } catch (error) {
    if (isBookmarkCapError(error)) {
      return Response.json({ error: bookmarkCapMessage }, { status: 409 });
    }
    if (!(error instanceof ImportFileError)) throw error;
    return Response.json({ error: error.message }, { status: 400 });
  }
};

async function readImport(request: Request) {
  if (Number(request.headers.get("content-length")) > importMaxBytes) {
    return null;
  }
  const reader = request.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let size = 0;
  let source = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return source + decoder.decode();
      size += value.byteLength;
      if (size > importMaxBytes) {
        await reader.cancel();
        return null;
      }
      source += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}
