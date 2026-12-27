import {
  bookmarkCapMessage,
  isBookmarkCapError,
  remainingBookmarkCapacity,
} from "#lib/server/bookmark-cap.ts";
import { importMaxBytes, importSizeError } from "#lib/import-file.ts";
import { ImportFileError } from "#lib/server/import-file.ts";
import { parseImport } from "#lib/server/parse-import.ts";
import {
  findImportDuplicates,
  importBookmarks,
} from "#lib/server/library-import.ts";
import type { RequestHandler } from "./$types";
import { requestSlots } from "#lib/server/request-slots.ts";

const importSlot = requestSlots(1);

export const POST: RequestHandler = async ({ locals, request, url }) => {
  if (request.headers.get("origin") !== url.origin) {
    return Response.json(
      { error: "Open Bookmarkable to import bookmarks." },
      {
        status: 403,
      },
    );
  }
  const operation = url.searchParams.get("operation");
  if (operation !== "preview" && operation !== "import") {
    return Response.json(
      { error: "Choose an import operation." },
      {
        status: 400,
      },
    );
  }
  if (!locals.account) return new Response(null, { status: 401 });
  const release = importSlot(locals.account.id);
  if (!release) {
    return Response.json(
      {
        error: "Bookmark import is busy. Try again shortly.",
      },
      {
        status: 429,
        headers: { "Retry-After": "2" },
      },
    );
  }
  try {
    const source = await readImport(
      request,
      AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]),
    );
    if (source === null) {
      return Response.json({ error: importSizeError }, { status: 413 });
    }
    const timeout = AbortSignal.timeout(15_000);
    const { bookmarks, ...summary } = await parseImport(
      source,
      url.searchParams.get("unread") === "1",
      AbortSignal.any([timeout, request.signal]),
    );
    if (operation === "import") {
      const added = await importBookmarks(bookmarks);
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
      sample: newBookmarks.slice(0, 5).map(({ url, title, tags, folders }) => ({
        folders,
        url,
        title,
        tags,
      })),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      return Response.json(
        {
          error: "Bookmark import timed out. Try a smaller file.",
        },
        {
          status: 408,
        },
      );
    }
    if (isBookmarkCapError(error)) {
      return Response.json({ error: bookmarkCapMessage }, { status: 409 });
    }
    if (!(error instanceof ImportFileError)) throw error;
    return Response.json({ error: error.message }, { status: 400 });
  } finally {
    release();
  }
};

async function readImport(request: Request, signal: AbortSignal) {
  if (Number(request.headers.get("content-length")) > importMaxBytes) {
    return null;
  }
  const reader = request.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let size = 0;
  let source = "";
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) return source + decoder.decode();
      size += value.byteLength;
      if (size > importMaxBytes) {
        await reader.cancel();
        return null;
      }
      source += decoder.decode(value, { stream: true });
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}
