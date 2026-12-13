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
import { database } from "./db.ts";

export const scopes = [
  "read",
  "feeds-read",
  "save",
  "organize",
  "feed-save",
  "cleanup",
  "private-cleanup",
  "feed-status",
];

function validScopes(values: string[]) {
  const library = values.includes("read");
  const feeds = values.includes("feeds-read");
  return (library || feeds) && values.every((s) => scopes.includes(s)) &&
    new Set(values).size === values.length &&
    (library ||
      (!values.includes("cleanup") && !values.includes("private-cleanup") &&
        !values.includes("save") && !values.includes("organize"))) &&
    (feeds ||
      (!values.includes("feed-status") && !values.includes("feed-save")));
}

const clients = z.record(
  z.string().regex(/^[\w.-]{1,100}$/),
  z.string().max(2048).url(),
);

export function mcpClients() {
  if (!env.MCP_CLIENTS) return;
  const entries = Object.entries(clients.parse(JSON.parse(env.MCP_CLIENTS)));
  for (const [, uri] of entries) {
    const url = new URL(uri);
    if (
      url.username || url.password || uri.includes("#") ||
      ["code", "state", "iss", "error"].some((key) =>
        url.searchParams.has(key)
      ) ||
      (url.protocol !== "https:" &&
        !(url.protocol === "http:" && loopbackHosts.includes(url.hostname)))
    ) throw new Error("Invalid MCP client callback.");
  }
  return entries.length ? new Map(entries) : undefined;
}

export function authorization(url: URL) {
  if (url.search.length > 8192) return;
  const p = url.searchParams;
  const client = p.get("client_id") ?? "";
  const uri = mcpClients()?.get(client);
  const challenge = p.get("code_challenge") ?? "";
  const resource = url.origin + "/mcp";
  const requested = (p.get("scope") || "read").split(" ");
  const state = p.get("state");
  if (
    !uri || uri !== p.get("redirect_uri") ||
    p.get("response_type") !== "code" ||
    p.get("code_challenge_method") !== "S256" ||
    !/^[\w-]{43}$/.test(challenge) ||
    p.get("resource") !== resource || !validScopes(requested) ||
    (state && state.length > 2048) ||
    new Set(p.keys()).size !== p.size
  ) return;
  return { client, uri, challenge, resource, requested, state };
}

type Grant = NonNullable<ReturnType<typeof authorization>>;

// A different session can become active in another tab between render and submit.
export function consentProof(sessionToken: string, grant: Grant) {
  return createHmac("sha256", sessionToken).update("bookmarkable:mcp:consent:")
    .update(JSON.stringify(grant)).digest("hex");
}

export function matchesConsent(
  proof: FormDataEntryValue | null,
  expected: string,
) {
  return typeof proof === "string" && tokenPattern.test(proof) &&
    timingSafeEqual(Buffer.from(proof, "hex"), Buffer.from(expected, "hex"));
}

export async function issueCode(
  session: string,
  grant: Grant,
  selected: FormData,
) {
  const scope = grant.requested.filter((s) =>
    s === "read" || s === "feeds-read" || selected.get(s) === "on"
  ).join(" ");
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
  const uri = mcpClients()?.get(client);
  const verifier = p.get("code_verifier") ?? "";
  const code = p.get("code") ?? "";
  if (
    !uri || p.get("redirect_uri") !== uri || p.get("resource") !== resource ||
    p.get("grant_type") !== "authorization_code" || !tokenPattern.test(code) ||
    !/^[a-zA-Z0-9._~-]{43,128}$/.test(verifier) ||
    new Set(p.keys()).size !== p.size
  ) return;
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
  const { rows } = await database().query<
    { user_id: string; client_id: string; redirect_uri: string; scope: string }
  >(
    `
 SELECT s.user_id,g.client_id,g.redirect_uri,g.scope FROM mcp_grants g
 JOIN app_sessions s ON s.id=g.session_id JOIN app_users u ON s.user_id=u.id
 WHERE access_hash=$1 AND resource=$2 AND g.expires_at>now() AND s.expires_at>now() AND u.disabled_at IS NULL`,
    [tokenHash(token), resource],
  );
  const grant = rows[0];
  if (grant && mcpClients()?.get(grant.client_id) === grant.redirect_uri) {
    const permissions = grant.scope.split(" ");
    if (!validScopes(permissions)) return;
    return { user: grant.user_id, permissions };
  }
}

export async function connections(user: string) {
  return (await database().query<
    { id: string; client_id: string; scope: string; expires_at: Date }
  >(
    `
 SELECT g.id,g.client_id,g.scope,g.expires_at FROM mcp_grants g JOIN app_sessions s ON s.id=g.session_id
 WHERE s.user_id=$1 AND g.access_hash IS NOT NULL AND g.expires_at>now() AND s.expires_at>now() ORDER BY g.expires_at DESC`,
    [user],
  )).rows;
}

export async function revokeConnection(user: string, id: string) {
  await database().query(
    "DELETE FROM mcp_grants g USING app_sessions s WHERE g.session_id=s.id AND s.user_id=$1 AND g.id=$2",
    [user, id],
  );
}
