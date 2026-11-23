import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { dev } from "$app/env";
import { z } from "zod";
import {
  accountCookieOptions,
  ceremonyCookie,
  ceremonySeconds,
  passkeyOrigin,
  sessionCookie,
  sessionSeconds,
  tokenHash,
  tokenPattern,
} from "#lib/server/accounts.ts";
import { database } from "#lib/server/db.ts";
import { securityEvent } from "#lib/server/security-events.ts";
import {
  allowAuthAttempt,
  availableInvitation,
  beginCeremony,
  finishCeremony,
} from "#lib/server/passkeys.ts";
import type { RequestHandler } from "./$types";

const requestInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("login") }),
  z.object({ action: z.literal("add") }),
  z.object({
    action: z.literal("check-invite"),
    token: z.string(),
  }),
  z.object({
    action: z.literal("invite"),
    token: z.string().regex(tokenPattern),
    name: z.string().trim().min(1).max(80).refine((name) =>
      !name.includes("\0")
    ),
  }),
  z.object({
    action: z.literal("verify"),
    response: z.looseObject({
      id: z.string().min(1).max(2048),
      response: z.object({}).passthrough(),
    }),
  }),
]);

function failure(status: number, error: string) {
  return Response.json({ error }, { status });
}

export const POST: RequestHandler = async (
  { cookies, getClientAddress, locals, request, url },
) => {
  const origin = passkeyOrigin(dev, url);
  if (url.origin !== origin || request.headers.get("origin") !== origin) {
    return failure(403, "Open Bookmarkable to sign in.");
  }

  const body = await request.text();
  if (body.length > 32000) {
    return failure(413, "The passkey response is too large.");
  }
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return failure(400, "Invalid sign-in request.");
  }
  const input = requestInput.safeParse(payload);
  if (!input.success) return failure(400, "Invalid sign-in request.");
  if (!await allowAuthAttempt(getClientAddress())) {
    return failure(429, "Try again in a minute.");
  }

  const cookieSettings = accountCookieOptions(dev, url);
  const sessionName = sessionCookie(cookieSettings.secure);
  const ceremonyName = ceremonyCookie(cookieSettings.secure);
  const action = input.data.action;
  if (action === "check-invite") {
    const available = tokenPattern.test(input.data.token) &&
      await availableInvitation(tokenHash(input.data.token));
    return Response.json({ available: Boolean(available) }, {
      headers: { "Cache-Control": "no-store" },
    });
  }
  if (action === "invite" && locals.account) {
    return failure(409, "Sign out or open this invite in a private window.");
  }
  if (action === "verify") {
    const ceremony = cookies.get(ceremonyName);
    cookies.delete(ceremonyName, cookieSettings);
    if (!ceremony || !tokenPattern.test(ceremony)) {
      return failure(400, "Start passkey setup or sign-in again.");
    }
    const result = await finishCeremony(
      ceremony,
      origin,
      input.data.response as unknown as
        | RegistrationResponseJSON
        | AuthenticationResponseJSON,
      locals.account,
      request.headers.get("user-agent") ?? "",
    );
    if (!result) {
      securityEvent("sign_in_rejected");
      return failure(400, "The passkey or invitation could not be verified.");
    }
    if (result.kind !== "login") {
      securityEvent("passkey_added");
    }
    if (result.token) {
      const previous = cookies.get(sessionName);
      if (previous) {
        await database().query(
          "DELETE FROM app_sessions WHERE token_hash = $1",
          [tokenHash(previous)],
        );
      }
      cookies.set(sessionName, result.token, {
        ...cookieSettings,
        maxAge: sessionSeconds,
      });
      securityEvent("sign_in");
    }
    return Response.json({
      ok: true,
      onboardingPending: result.onboardingPending,
    });
  }
  const result = await beginCeremony(
    action,
    origin,
    locals.account,
    action === "invite" ? input.data : undefined,
  );
  if (!result) {
    return failure(
      403,
      action === "invite"
        ? "This invitation is unavailable."
        : "Sign in again before adding a passkey.",
    );
  }
  cookies.set(ceremonyName, result.cookie, {
    ...cookieSettings,
    maxAge: ceremonySeconds,
  });
  return Response.json(result.options);
};
