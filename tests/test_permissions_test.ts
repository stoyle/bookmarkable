import assert from "node:assert/strict";

Deno.test("regression tests explicitly deny network access", async () => {
  assert.equal((await Deno.permissions.query({ name: "net" })).state, "denied");
});
