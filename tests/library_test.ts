import assert from "node:assert/strict";
import { libraryQuery, libraryUrl } from "../src/lib/library-url.ts";

Deno.test("live search normalizes input the same way as a library request", () => {
  assert.equal(libraryQuery("  brook\0lyn  "), "brooklyn");
  assert.equal(libraryQuery("x".repeat(400)).length, 300);
  assert.equal(
    libraryUrl({ view: "queue", query: libraryQuery(" train "), tag: "trips" }),
    "/?view=queue&q=train&tag=trips",
  );
});
