import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import { env } from "node:process";
import { z } from "zod";
import {
  loopbackHosts,
  secretToken,
  tokenHash,
  tokenPattern,
} from "./accounts.ts";
import { requiredRead, validScopes } from "../assistant-permissions.ts";
import { database } from "./db.ts";

export { scopes } from "../assistant-permissions.ts";

const clients = z.record(
  z.string().regex(/^[\w.-]{1,100}$/),
  z.string().max(2048).url(),
);

export function userChoiceEnabled() {
  return env.MCP_ENABLED === "true";
}

export function callbackDetails(uri: string) {
  const url = new URL(uri);
  return { origin: url.origin, local: loopbackHosts.includes(url.hostname) };
}

function validCallback(uri: string) {
  if (uri.length > 2048 || !URL.canParse(uri)) return false;
  const url = new URL(uri);
  return (
    !url.username &&
    !url.password &&
    !uri.includes("#") &&
    !["code", "state", "iss", "error"].some((key) =>
      url.searchParams.has(key),
    ) &&
    (url.protocol === "https:" ||
      (url.protocol === "http:" && loopbackHosts.includes(url.hostname)))
  );
}

export function mcpClients() {
  const entries = env.MCP_CLIENTS
    ? Object.entries(clients.parse(JSON.parse(env.MCP_CLIENTS)))
    : [];
  for (const [, uri] of entries) {
    if (!validCallback(uri)) throw new Error("Invalid MCP client callback.");
  }
  return entries.length || userChoiceEnabled() ? new Map(entries) : undefined;
}

// Public identifiers bind exactly one callback. Registration conveys no trust,
// stores no data and never fetches client-supplied URLs.
function publicClientId(uri: string) {
  if (!userChoiceEnabled() || !validCallback(uri) || new URL(uri).href !== uri)
    return;
  return "dcr:" + createHash("sha256").update(uri).digest("base64url");
}

const registration = z.object({
  redirect_uris: z.tuple([z.string()]),
  token_endpoint_auth_method: z.literal("none").optional(),
  grant_types: z
    .array(z.string())
    .refine((values) => values.includes("authorization_code"))
    .optional(),
  response_types: z.tuple([z.literal("code")]).optional(),
});

export function registerMcpClient(input: unknown) {
  const parsed = registration.safeParse(input);
  if (!parsed.success) return;
  const client_id = publicClientId(parsed.data.redirect_uris[0]);
  if (!client_id) return;
  return {
    client_id,
    redirect_uris: parsed.data.redirect_uris,
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code"],
    response_types: ["code"],
  };
}

function matchesClient(client: string, uri: string) {
  return client.startsWith("dcr:")
    ? publicClientId(uri) === client
    : mcpClients()?.get(client) === uri;
}

export function authorization(url: URL) {
  if (url.search.length > 8192) return;
  const p = url.searchParams;
  const client = p.get("client_id") ?? "";
  const uri = p.get("redirect_uri") ?? "";
  const challenge = p.get("code_challenge") ?? "";
  const resource = url.origin + "/mcp";
  const requested = (p.get("scope") || "read").split(" ");
  const state = p.get("state");
  if (
    !uri ||
    !matchesClient(client, uri) ||
    p.get("response_type") !== "code" ||
    p.get("code_challenge_method") !== "S256" ||
    !/^[\w-]{43}$/.test(challenge) ||
    p.get("resource") !== resource ||
    !validScopes(requested) ||
    (state && state.length > 2048) ||
    new Set(p.keys()).size !== p.size
  )
    return;
  return { client, uri, challenge, resource, requested, state };
}

type Grant = NonNullable<ReturnType<typeof authorization>>;

// A different session can become active in another tab between render and submit.
export function consentProof(sessionToken: string, grant: Grant) {
  return createHmac("sha256", sessionToken)
    .update("bookmarkable:mcp:consent:")
    .update(JSON.stringify(grant))
    .digest("hex");
}

export function matchesConsent(
  proof: FormDataEntryValue | null,
  expected: string,
) {
  return (
    typeof proof === "string" &&
    tokenPattern.test(proof) &&
    timingSafeEqual(Buffer.from(proof, "hex"), Buffer.from(expected, "hex"))
  );
}

export function approvedScopes(requested: string[], form: FormData) {
  const both = requested.includes("read") && requested.includes("feeds-read");
  const selected = requested.filter((scope) => {
    const read = requiredRead(scope);
    if (both && form.get(read) !== "on") return false;
    return scope === read || form.get(scope) === "on";
  });
  return validScopes(selected) ? selected : undefined;
}

export async function issueCode(
  session: string,
  grant: Grant,
  selected: FormData,
) {
  const selectedScopes = approvedScopes(grant.requested, selected);
  if (!selectedScopes) throw new Error("Select a read permission.");
  const scope = selectedScopes.join(" ");
  const code = secretToken();
  await database().query(
    `INSERT INTO mcp_grants(session_id,client_id,redirect_uri,resource,scope,challenge,code_hash,expires_at)
 VALUES ($1,$2,$3,$4,$5,$6,$7,now()+interval '2 minutes')`,
    [
      session,
      grant.client,
      grant.uri,
      grant.resource,
      scope,
      grant.challenge,
      tokenHash(code),
    ],
  );
  return code;
}

export async function exchangeCode(p: URLSearchParams, resource: string) {
  const client = p.get("client_id") ?? "";
  const uri = p.get("redirect_uri") ?? "";
  const verifier = p.get("code_verifier") ?? "";
  const code = p.get("code") ?? "";
  if (
    !uri ||
    !matchesClient(client, uri) ||
    p.get("resource") !== resource ||
    p.get("grant_type") !== "authorization_code" ||
    !tokenPattern.test(code) ||
    !/^[a-zA-Z0-9._~-]{43,128}$/.test(verifier) ||
    new Set(p.keys()).size !== p.size
  )
    return;
  const access = secretToken();
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const { rows } = await database().query<{ scope: string; seconds: number }>(
    `
 UPDATE mcp_grants g SET code_hash=NULL,access_hash=$1,expires_at=least(s.expires_at,now()+interval '24 hours')
 FROM app_sessions s JOIN app_users u ON u.id=s.user_id
 WHERE g.session_id=s.id AND g.code_hash=$2 AND g.challenge=$3 AND g.client_id=$4
 AND g.redirect_uri=$5 AND g.resource=$6 AND g.expires_at>now() AND s.expires_at>now() AND u.disabled_at IS NULL
 RETURNING g.scope, floor(extract(epoch from g.expires_at-now()))::int AS seconds`,
    [tokenHash(access), tokenHash(code), challenge, client, uri, resource],
  );
  if (rows[0] && validScopes(rows[0].scope.split(" "))) {
    return {
      access_token: access,
      token_type: "Bearer",
      expires_in: rows[0].seconds,
      scope: rows[0].scope,
    };
  }
}

export async function authenticateMcp(header: string | null, resource: string) {
  const token = /^Bearer ([a-f0-9]{64})$/i.exec(header ?? "")?.[1];
  if (!token) return;
  const { rows } = await database().query<{
    user_id: string;
    client_id: string;
    redirect_uri: string;
    scope: string;
  }>(
    `
 SELECT s.user_id,g.client_id,g.redirect_uri,g.scope FROM mcp_grants g
 JOIN app_sessions s ON s.id=g.session_id JOIN app_users u ON s.user_id=u.id
 WHERE access_hash=$1 AND resource=$2 AND g.expires_at>now() AND s.expires_at>now() AND u.disabled_at IS NULL`,
    [tokenHash(token), resource],
  );
  const grant = rows[0];
  if (grant && matchesClient(grant.client_id, grant.redirect_uri)) {
    const permissions = grant.scope.split(" ");
    if (!validScopes(permissions)) return;
    return { user: grant.user_id, permissions };
  }
}

export async function connections(user: string) {
  return (
    await database().query<{
      id: string;
      client_id: string;
      redirect_uri: string;
      scope: string;
      expires_at: Date;
    }>(
      `
 SELECT g.id,g.client_id,g.redirect_uri,g.scope,g.expires_at FROM mcp_grants g JOIN app_sessions s ON s.id=g.session_id
 WHERE s.user_id=$1 AND g.access_hash IS NOT NULL AND g.expires_at>now() AND s.expires_at>now() ORDER BY g.expires_at DESC`,
      [user],
    )
  ).rows.map(({ redirect_uri, ...grant }) => ({
    ...grant,
    origin: new URL(redirect_uri).origin,
  }));
}

export async function revokeConnection(user: string, id: string) {
  await database().query(
    "DELETE FROM mcp_grants g USING app_sessions s WHERE g.session_id=s.id AND s.user_id=$1 AND g.id=$2",
    [user, id],
  );
}

// An access token may lose permissions, but only a fresh OAuth flow can
// issue a token with more. Check the original value atomically across tabs.
export async function restrictConnection(
  user: string,
  id: string,
  previous: string,
  selected: string[],
) {
  const active = previous.split(" ");
  if (
    !validScopes(selected) ||
    !selected.every((scope) => active.includes(scope))
  )
    return false;
  const result = await database().query(
    `UPDATE mcp_grants g SET scope=$4 FROM app_sessions s
     WHERE g.session_id=s.id AND s.user_id=$1 AND g.id=$2 AND g.scope=$3
     AND g.access_hash IS NOT NULL AND g.expires_at>now() AND s.expires_at>now()`,
    [user, id, previous, selected.join(" ")],
  );
  return result.rowCount === 1;
}
