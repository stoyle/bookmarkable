import assert from "node:assert/strict";
import {
  contactInbox,
  expireContactMessages,
  submitContact,
  unreadContactCount,
  updateContact,
} from "../src/lib/server/contact-messages.ts";
import { database } from "../src/lib/server/db.ts";
import {
  libraryQuery,
  ownerId,
  withLibrary,
} from "../src/lib/server/library-db.ts";

const db = database();
const message = {
  name: "Example sender",
  email: "sender@example.org",
  phone: "",
  message: "A plain text message",
};

try {
  const address = "192.0.2.1";
  const submissions = await Promise.all(
    Array.from({ length: 8 }, () => submitContact(message, address)),
  );
  assert.equal(submissions.filter(Boolean).length, 5);
  assert.equal(await unreadContactCount(), 5);
  assert.ok(
    await submitContact({ ...message, phone: "+47 123 45 678" }, "192.0.2.2"),
  );

  const inbox = await contactInbox(1);
  assert.equal(inbox.messages.length, 6);
  assert.equal(inbox.hasNext, false);
  const [newest, older] = inbox.messages;
  assert.equal(newest.phone, "+47 123 45 678");
  assert.equal(older.phone, null);
  assert.equal(newest.message, message.message);

  await updateContact(newest.id, "read");
  assert.equal(await unreadContactCount(), 5);
  await updateContact(newest.id, "unread");
  assert.equal(await unreadContactCount(), 6);

  await db.query(
    "UPDATE contact_messages SET created_at = now() - interval '91 days' WHERE id = $1",
    [older.id],
  );
  assert.equal(await unreadContactCount(), 5);
  assert.equal((await contactInbox(1)).messages.length, 5);
  await expireContactMessages();
  await updateContact(newest.id, "delete");
  assert.equal((await db.query("SELECT id FROM contact_messages")).rowCount, 4);

  await assert.rejects(
    withLibrary(ownerId, () => libraryQuery("SELECT * FROM contact_messages")),
    { code: "42501" },
  );
} finally {
  await db.end();
}
