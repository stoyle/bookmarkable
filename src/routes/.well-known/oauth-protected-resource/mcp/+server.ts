import { mcpOrigin } from "#lib/server/mcp-origin.ts";
import { scopes } from "#lib/server/mcp-auth.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ url }) => {
  const issuer = mcpOrigin(url);
  return Response.json({
    resource: issuer + "/mcp",
    authorization_servers: [issuer],
    scopes_supported: scopes,
    bearer_methods_supported: ["header"],
  });
};
