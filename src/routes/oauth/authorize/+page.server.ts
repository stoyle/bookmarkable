import { error, redirect } from "@sveltejs/kit";
import { mcpOrigin } from "#lib/server/mcp-origin.ts";
import { authorization, issueCode } from "#lib/server/mcp-auth.ts";
import type { Actions, PageServerLoad } from "./$types";

function consent(url: URL, account: App.Locals["account"]) {
  mcpOrigin(url);
  const grant = authorization(url);
  if (!grant) error(400, "Invalid MCP authorization request.");
  if (!account?.sessionId || !account.recent) {
    redirect(
      303,
      "/login?" + new URLSearchParams({ next: url.pathname + url.search }),
    );
  }
  return { grant, session: account.sessionId, name: account.name };
}

export const load: PageServerLoad = ({ url, locals }) => {
  const { grant, name } = consent(url, locals.account);
  return {
    client: grant.client,
    uri: grant.uri,
    requested: grant.requested,
    name,
  };
};

export const actions: Actions = {
  default: async ({ url, locals, request }) => {
    if (request.headers.get("origin") !== url.origin) {
      error(
        403,
        "Invalid origin.",
      );
    }
    const { grant, session } = consent(url, locals.account);
    const form = await request.formData();
    const target = new URL(grant.uri);
    if (grant.state !== null) target.searchParams.set("state", grant.state);
    target.searchParams.set("iss", url.origin);
    if (form.get("decision") === "allow") {
      const scope = grant.requested.filter((s) => s === "read" || form.has(s))
        .join(" ");
      target.searchParams.set("code", await issueCode(session, grant, scope));
    } else target.searchParams.set("error", "access_denied");
    redirect(303, target.href, { external: [target.origin] });
  },
};
