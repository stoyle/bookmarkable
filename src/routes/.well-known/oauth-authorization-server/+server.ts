import { mcpOrigin } from "#lib/server/mcp-origin.ts";
import { scopes, userChoiceEnabled } from "#lib/server/mcp-auth.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ url }) => {
  const issuer = mcpOrigin(url);
  return Response.json({
    issuer,
    authorization_response_iss_parameter_supported: true,
    authorization_endpoint: issuer + "/oauth/authorize",
    registration_endpoint: userChoiceEnabled()
      ? issuer + "/oauth/register"
      : undefined,
    token_endpoint: issuer + "/oauth/token",
    scopes_supported: scopes,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
  });
};
