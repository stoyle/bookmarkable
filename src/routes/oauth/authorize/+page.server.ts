import { dev } from "$app/env";
import { accountCookieOptions, sessionCookie } from "#lib/server/accounts.ts";
import { type Cookies, error, redirect } from "@sveltejs/kit";
import { mcpOrigin } from "#lib/server/mcp-origin.ts";
import {
  approvedScopes,
  authorization,
  callbackDetails,
  consentProof,
  issueCode,
  matchesConsent,
} from "#lib/server/mcp-auth.ts";
import type { Actions, PageServerLoad } from "./$types";

function consent(url: URL, account: App.Locals["account"], cookies: Cookies) {
  mcpOrigin(url);
  const grant = authorization(url);
  if (!grant) error(400, "Invalid MCP authorization request.");
  if (!account?.sessionId || !account.recent) {
    redirect(
      303,
      "/login?" + new URLSearchParams({ next: url.pathname + url.search }),
    );
  }
  const token = cookies.get(
    sessionCookie(accountCookieOptions(dev, url).secure),
  );
  if (!token) error(403, "Sign in again.");
  return {
    grant,
    session: account.sessionId,
    name: account.name,
    proof: consentProof(token, grant),
  };
}

export const load: PageServerLoad = ({ url, locals, cookies }) => {
  const { grant, name, proof } = consent(url, locals.account, cookies);
  return {
    client: grant.client,
    ...callbackDetails(grant.uri),
    uri: grant.uri,
    requested: grant.requested,
    name,
    proof,
  };
};

export const actions = {
  default: async ({ url, locals, request, cookies }) => {
    if (request.headers.get("origin") !== url.origin) {
      error(
        403,
        "Invalid origin.",
      );
    }
    const { grant, session, proof } = consent(url, locals.account, cookies);
    const form = await request.formData();
    if (!matchesConsent(form.get("consent"), proof)) {
      error(403, "The account or connection request changed. Start again.");
    }
    // Never send a user who declined to an unverified website.
    if (grant.client.startsWith("dcr:") && form.get("decision") !== "allow") {
      redirect(303, "/connecting-ai");
    }
    const target = new URL(grant.uri);
    if (grant.state !== null) target.searchParams.set("state", grant.state);
    target.searchParams.set("iss", url.origin);
    if (form.get("decision") === "allow") {
      if (!approvedScopes(grant.requested, form)) {
        error(400, "Select at least one read permission.");
      }
      target.searchParams.set("code", await issueCode(session, grant, form));
    } else target.searchParams.set("error", "access_denied");
    // Browsers can apply form-action 'self' to a POST's redirects. Finish
    // the POST here and navigate from the resulting document instead.
    return { callback: target.href };
  },
} satisfies Actions;
