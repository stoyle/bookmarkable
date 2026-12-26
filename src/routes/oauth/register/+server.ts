import { error } from "@sveltejs/kit";
import { registerMcpClient, userChoiceEnabled } from "#lib/server/mcp-auth.ts";
import { mcpOrigin } from "#lib/server/mcp-origin.ts";
import {
  readPublicRequestText,
  requestRateLimit,
} from "#lib/server/public-requests.ts";
import { requestSlots } from "#lib/server/request-slots.ts";
import type { RequestHandler } from "./$types";

const limited = requestRateLimit(120, 30, 60_000);
const slot = requestSlots(3, 2);

export const POST: RequestHandler = async ({
  request,
  url,
  getClientAddress,
}) => {
  mcpOrigin(url);
  if (!userChoiceEnabled()) error(404, "Registration unavailable.");
  const invalid = (status = 400) =>
    Response.json({ error: "invalid_client_metadata" }, { status });
  if (
    request.headers.has("cookie") ||
    request.headers.has("origin") ||
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
      "application/json"
  )
    return invalid();
  const address = getClientAddress();
  if (limited(address)) return new Response(null, { status: 429 });
  const release = slot(address);
  if (!release) return new Response(null, { status: 429 });
  try {
    const body = await readPublicRequestText(request, 8192);
    if ("status" in body) return invalid(body.status);
    let metadata: unknown;
    try {
      metadata = JSON.parse(body.text);
    } catch {
      return invalid();
    }
    const client = registerMcpClient(metadata);
    return client
      ? Response.json(client, {
          status: 201,
          headers: { "Cache-Control": "no-store" },
        })
      : invalid();
  } finally {
    release();
  }
};
