import { dev } from "$app/env";
import { redirect } from "@sveltejs/kit";
import {
  accountCookieOptions,
  sessionCookie,
  tokenHash,
} from "#lib/server/accounts.ts";
import { database } from "#lib/server/db.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async ({ cookies, request, url }) => {
  if (request.headers.get("origin") !== url.origin) {
    return new Response(null, { status: 403 });
  }
  const options = accountCookieOptions(dev, url);
  const name = sessionCookie(options.secure);
  const session = cookies.get(name);
  if (session) {
    await database().query("DELETE FROM app_sessions WHERE token_hash = $1", [
      tokenHash(session),
    ]);
  }
  cookies.delete(name, options);
  redirect(303, "/login");
};
