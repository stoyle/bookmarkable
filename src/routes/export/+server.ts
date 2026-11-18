import { libraryExport } from "#lib/server/library-export.ts";
import { withLibrary } from "#lib/server/library-db.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ request, locals }) => {
  const account = locals.account;
  if (!account) return new Response(null, { status: 401 });
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return new Response(null, { status: 403 });
  }
  const encoder = new TextEncoder();
  const chunks = libraryExport();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const chunk = await withLibrary(account.id, () => chunks.next());
      if (chunk.done) controller.close();
      else controller.enqueue(encoder.encode(chunk.value));
    },
    async cancel() {
      await chunks.return();
    },
  });
  const day = new Date().toISOString().slice(0, 10);
  return new Response(stream, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="bookmarkable-${day}.json"`,
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
};
