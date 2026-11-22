import type { z } from "zod";
import type { contactInput } from "../contact-input.ts";
import { tokenHash } from "./accounts.ts";
import { database } from "./db.ts";

const expired = "created_at <= now() - interval '90 days'";
const pageSize = 20;

interface ContactMessage {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  message: string;
  created_at: Date;
  read_at: Date | null;
}

export async function submitContact(
  { name, email, phone, message }: z.output<typeof contactInput>,
  address: string,
) {
  // Share the existing limiter's expiry cleanup. Contact and sign-in use distinct keys.
  const result = await database().query(
    `WITH accepted AS (
       INSERT INTO app_auth_limits (key, requests, resets_at)
       VALUES ($1, 1, now() + interval '15 minutes')
       ON CONFLICT (key) DO UPDATE SET
         requests = CASE WHEN app_auth_limits.resets_at <= now() THEN 1 ELSE app_auth_limits.requests + 1 END,
         resets_at = CASE WHEN app_auth_limits.resets_at <= now() THEN excluded.resets_at ELSE app_auth_limits.resets_at END
       WHERE app_auth_limits.resets_at <= now() OR app_auth_limits.requests < 5
       RETURNING 1
     )
     INSERT INTO contact_messages (name, email, phone, message)
     SELECT $2, $3, $4, $5 FROM accepted`,
    [tokenHash(`contact:${address}`), name, email, phone || null, message],
  );
  return result.rowCount === 1;
}

export async function contactInbox(page: number) {
  const { rows } = await database().query<ContactMessage>(
    `SELECT id, name, email, phone, message, created_at, read_at
     FROM contact_messages WHERE NOT (${expired})
     ORDER BY created_at DESC, id DESC LIMIT $1 OFFSET $2`,
    [pageSize + 1, (page - 1) * pageSize],
  );
  return {
    messages: rows.slice(0, pageSize),
    hasNext: rows.length > pageSize,
  };
}

export async function unreadContactCount() {
  const { rows } = await database().query<{ count: number }>(
    `SELECT count(*)::int AS count FROM contact_messages
     WHERE read_at IS NULL AND NOT (${expired})`,
  );
  return rows[0].count;
}

export async function updateContact(
  id: string,
  operation: "read" | "unread" | "delete",
) {
  if (operation === "delete") {
    await database().query("DELETE FROM contact_messages WHERE id = $1", [id]);
  } else {
    await database().query(
      `UPDATE contact_messages
       SET read_at = CASE WHEN $2 THEN coalesce(read_at, now()) ELSE NULL END
       WHERE id = $1 AND NOT (${expired})`,
      [id, operation === "read"],
    );
  }
}

export async function expireContactMessages() {
  await database().query(`DELETE FROM contact_messages WHERE ${expired}`);
}
