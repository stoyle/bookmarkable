import { test } from "node:test";
import assert from "node:assert/strict";
import {
  onboardingReturn,
  tourPath,
  tourStep,
  tourSteps,
} from "../src/lib/onboarding.ts";

test("the tour opens at the first step and preserves Account replay between steps", () => {
  assert.deepEqual([...tourSteps], [
    "welcome",
    "save",
    "read",
    "feeds",
    "find",
  ]);
  assert.equal(tourStep(null), "welcome");
  assert.equal(tourStep("unexpected"), "welcome");
  for (const step of tourSteps) {
    const url = new URL(tourPath(step, true), "https://bookmarkable.example");
    assert.equal(url.pathname, "/onboarding");
    assert.equal(tourStep(url.searchParams.get("step")), step);
    assert.equal(url.searchParams.get("replay"), "1");
  }
  assert.equal(tourPath("welcome"), "/onboarding");
});

test("the tour can resume a local sign-in destination without dropping its fragment", () => {
  const origin = "https://bookmarkable.example";
  assert.equal(
    onboardingReturn("/capture#url=example", origin),
    "/capture#url=example",
  );
  assert.equal(
    onboardingReturn("/feeds?view=today", origin),
    "/feeds?view=today",
  );
  for (
    const url of [
      "//outside.example",
      "/\\outside.example",
      "/onboarding?step=read",
      "/login",
      "/auth",
    ]
  ) {
    assert.equal(onboardingReturn(url, origin), null);
  }
});
