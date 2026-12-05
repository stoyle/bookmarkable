import { test } from "node:test";
import assert from "node:assert/strict";
import { contactInput, contactLimits } from "../src/lib/contact-input.ts";

const fields = {
  name: " Example person ",
  email: "reader@example.org",
  phone: "",
  message: "A message\r\nwith two lines.",
};

test("contact info requires a name and valid email, with optional phone", () => {
  assert.deepEqual(contactInput.parse(fields), {
    ...fields,
    name: "Example person",
    message: "A message\nwith two lines.",
  });
  assert.equal(contactInput.safeParse({ ...fields, name: " " }).success, false);
  assert.equal(
    contactInput.safeParse({ ...fields, email: "invalid" }).success,
    false,
  );
  assert.equal(
    contactInput.safeParse({ ...fields, phone: "+47 123 45 678" }).success,
    true,
  );
});

test("contact data has server-side length limits and rejects null bytes", () => {
  for (const [field, max] of Object.entries(contactLimits)) {
    assert.equal(
      contactInput.safeParse({ ...fields, [field]: "x".repeat(max + 1) })
        .success,
      false,
    );
  }
  assert.equal(
    contactInput.safeParse({ ...fields, message: "Message\0" }).success,
    false,
  );
  assert.equal(
    contactInput.safeParse({
      ...fields,
      message: "x".repeat(contactLimits.message),
    }).success,
    true,
  );
});
