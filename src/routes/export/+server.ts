import { libraryExportBody } from "#lib/server/library-export.ts";
import { requestSlots } from "#lib/server/request-slots.ts";
import type { RequestHandler } from "./$types";

const exportSlot = requestSlots(2);

const exportLibrary: RequestHandler = ({ request, locals }) => {
  const account = locals.account;
  if (!account) return new Response(null, { status: 401 });
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return new Response(null, { status: 403 });
  }
  const day = new Date().toISOString().slice(0, 10);
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Disposition": `attachment; filename="bookmarkable-${day}.json"`,
    "Cross-Origin-Resource-Policy": "same-origin",
  };
  if (request.method === "HEAD") return new Response(null, { headers });
  const release = exportSlot(account.id);
  if (!release) {
    return new Response("Library exports are busy. Try again shortly.", {
      status: 429,
      headers: { "Retry-After": "30" },
    });
  }
  const signal = AbortSignal.any([
    request.signal,
    AbortSignal.timeout(5 * 60_000),
  ]);
  return new Response(libraryExportBody(account.id, signal, release), {
    headers,
  });
};

export const GET = exportLibrary;
export const HEAD = exportLibrary;
