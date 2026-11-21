type SecurityEvent =
  | "sign_in"
  | "sign_in_rejected"
  | "passkey_added"
  | "passkey_removed"
  | "sessions_revoked"
  | "invite_created"
  | "invite_revoked"
  | "account_suspended"
  | "account_restored"
  | "account_deleted"
  | "account_deletion_scheduled"
  | "account_deletion_canceled";

export function securityEvent(
  event: SecurityEvent,
  {
    actor,
    target,
    count,
    alert = false,
  }: { actor?: string; target?: string; count?: number; alert?: boolean } = {},
) {
  const line = JSON.stringify({
    type: "security",
    at: new Date().toISOString(),
    event,
    outcome: event === "sign_in_rejected" ? "failure" : "success",
    actor,
    target,
    count,
    alert,
  });
  if (alert) console.warn(line);
  else console.info(line);
}
