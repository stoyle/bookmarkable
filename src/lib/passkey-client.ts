import {
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";

async function authRequest(data: object) {
  const response = await fetch("/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const body = await response.json();
  if (!response.ok) {
    throw new Error(body.error ?? "Could not use this passkey.");
  }
  return body;
}

export async function checkInvitation(token: string) {
  const result = await authRequest({ action: "check-invite", token });
  return result.available === true;
}

export async function usePasskey(
  request:
    | { action: "login" | "add" }
    | {
        action: "invite";
        name: string;
        token: string;
      },
) {
  const optionsJSON = await authRequest(request);
  const response =
    request.action === "login"
      ? await startAuthentication({ optionsJSON })
      : await startRegistration({ optionsJSON });
  const result = await authRequest({ action: "verify", response });
  return { onboardingPending: result.onboardingPending === true };
}
