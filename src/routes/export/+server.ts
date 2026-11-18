import { libraryExport } from "#lib/server/library-export.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ request }) => {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return new Response(null, { status: 403 });
  }
  const encoder = new TextEncoder();
  const chunks = libraryExport();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const chunk = await chunks.next();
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
