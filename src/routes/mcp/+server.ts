import { scopeChallenge } from "#lib/server/mcp-access.ts";
import { mcpOrigin } from "#lib/server/mcp-origin.ts";
import { authenticateMcp } from "#lib/server/mcp-auth.ts";
import { handleMcp, maxRequestBodySize } from "#lib/server/mcp.ts";
import {
  readPublicRequestText,
  requestRateLimit,
} from "#lib/server/public-requests.ts";
import { requestSlots } from "#lib/server/request-slots.ts";
import type { RequestHandler } from "./$types";

const limited = requestRateLimit(1200, 300, 60_000);
const ingress = requestSlots(8, 4);
const lookup = requestSlots(3, 2);

function challenge(origin: string) {
  return new Response(null, {
    status: 401,
    headers: {
      "WWW-Authenticate":
        `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`,
    },
  });
}

export const POST: RequestHandler = async (
  { request, url, getClientAddress },
) => {
  const origin = mcpOrigin(url);
  const source = request.headers.get("origin");
  if (source !== null && source !== origin) {
    return new Response(null, { status: 403 });
  }
  const authorization = request.headers.get("authorization");
  if (!authorization) return challenge(origin);
  const address = getClientAddress();
  if (limited(address)) return new Response(null, { status: 429 });
  const release = ingress(address);
  if (!release) return new Response(null, { status: 429 });
  try {
    // Authenticate after the bounded upload so a slow request cannot hold
    // an old grant while its owner revokes access.
    const body = await readPublicRequestText(request, maxRequestBodySize);
    if ("status" in body) return new Response(null, { status: body.status });
    const finish = lookup(address);
    if (!finish) return new Response(null, { status: 429 });
    const grant = await authenticateMcp(authorization, origin + "/mcp").finally(
      finish,
    );
    if (!grant) return challenge(origin);
    const challengeResponse = scopeChallenge(
      body.text,
      grant.permissions,
      origin,
    );
    if (challengeResponse) return challengeResponse;
    const headers = new Headers();
    for (
      const key of [
        "accept",
        "content-type",
        "mcp-method",
        "mcp-name",
        "mcp-protocol-version",
        "mcp-session-id",
      ]
    ) {
      const value = request.headers.get(key);
      if (value !== null) headers.set(key, value);
    }
    const rpc = new Request(origin + "/mcp", {
      method: "POST",
      headers,
      body: body.text,
      signal: request.signal,
    });
    return await handleMcp(rpc, grant.user, grant.permissions);
  } finally {
    release();
  }
};
