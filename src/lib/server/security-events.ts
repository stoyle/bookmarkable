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
  | "copies_cleared"
  | "publisher_copies_cleared"
  | "copy_block_added"
  | "copy_block_removed"
  | "library_deleted"
  | "account_deleted"
  | "account_deletion_scheduled"
  | "account_deletion_canceled";

export function securityEvent(
  event: SecurityEvent,
  {
    count,
    alert = false,
  }: { count?: number; alert?: boolean } = {},
) {
  const line = JSON.stringify({
    type: "security",
    at: new Date().toISOString(),
    event,
    outcome: event === "sign_in_rejected" ? "failure" : "success",
    count,
    alert,
  });
  if (alert) console.warn(line);
  else console.info(line);
}
