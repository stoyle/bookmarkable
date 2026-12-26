import {
  readPublicRequestText,
  requestRateLimit,
} from "#lib/server/public-requests.ts";
import { requestSlots } from "#lib/server/request-slots.ts";
import { mcpOrigin } from "#lib/server/mcp-origin.ts";
import { exchangeCode } from "#lib/server/mcp-auth.ts";
import type { RequestHandler } from "./$types";

const limited = requestRateLimit(120, 30, 60_000);
const slot = requestSlots(3, 2);
export const POST: RequestHandler = async ({
  request,
  url,
  getClientAddress,
}) => {
  const resource = mcpOrigin(url) + "/mcp";
  const type = request.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  if (
    request.headers.has("cookie") ||
    request.headers.has("origin") ||
    (type !== "application/oauth-token" &&
      type !== "application/x-www-form-urlencoded")
  )
    return Response.json({ error: "invalid_request" }, { status: 400 });
  const address = getClientAddress();
  if (limited(address)) return new Response(null, { status: 429 });
  const release = slot(address);
  if (!release) return new Response(null, { status: 429 });
  try {
    const body = await readPublicRequestText(request, 8192);
    if ("status" in body) {
      return Response.json(
        { error: "invalid_request" },
        {
          status: body.status,
        },
      );
    }
    const token = await exchangeCode(new URLSearchParams(body.text), resource);
    return token
      ? Response.json(token)
      : Response.json({ error: "invalid_grant" }, { status: 400 });
  } finally {
    release();
  }
};
