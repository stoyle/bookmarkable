import { mcpOrigin } from "#lib/server/mcp-origin.ts";
import { authenticateMcp } from "#lib/server/mcp-auth.ts";
import { handleMcp } from "#lib/server/mcp.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async ({ request, url }) => {
  const origin = mcpOrigin(url);
  const source = request.headers.get("origin");
  if (source !== null && source !== origin) {
    return new Response(null, { status: 403 });
  }
  const grant = await authenticateMcp(
    request.headers.get("authorization"),
    origin + "/mcp",
  );
  if (!grant) {
    return new Response(null, {
      status: 401,
      headers: {
        "WWW-Authenticate":
          `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`,
      },
    });
  }
  return handleMcp(request, grant.user, grant.permissions);
};
