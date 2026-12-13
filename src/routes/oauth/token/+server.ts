import { mcpOrigin } from "#lib/server/mcp-origin.ts";
import { exchangeCode } from "#lib/server/mcp-auth.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async ({ request, url }) => {
  const resource = mcpOrigin(url) + "/mcp";
  const type = request.headers.get("content-type")?.split(";")[0].trim()
    .toLowerCase();
  if (
    request.headers.has("cookie") || request.headers.has("origin") ||
    (type !== "application/oauth-token" &&
      type !== "application/x-www-form-urlencoded")
  ) return Response.json({ error: "invalid_request" }, { status: 400 });
  const body = await request.text();
  const token = body.length <= 8192 &&
    await exchangeCode(new URLSearchParams(body), resource);
  return token
    ? Response.json(token)
    : Response.json({ error: "invalid_grant" }, { status: 400 });
};
