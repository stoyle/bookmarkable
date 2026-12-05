import { readFile } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { parse } from "svelte/compiler";
import ts from "typescript";

test("background feed checks keep one indicator across consecutive batches", async () => {
  const source = await readFile(
    new URL("../src/routes/+layout.svelte", import.meta.url),
    "utf8",
  );
  const { instance } = parse(source, { modern: true });
  const effect = instance?.content.body.find((statement) =>
    "start" in statement && "end" in statement &&
    typeof statement.start === "number" && typeof statement.end === "number" &&
    source.slice(statement.start, statement.end).includes(
      'fetch("/feeds/refresh"',
    )
  );
  assert.ok(
    effect && "start" in effect && "end" in effect &&
      typeof effect.start === "number" && typeof effect.end === "number",
  );

  const timers = new Map<number, { callback: () => void; delay: number }>();
  const responses: PromiseWithResolvers<Response>[] = [];
  let timerId = 0;
  const context = {
    $effect: (run: () => void) => run(),
    AbortController,
    background: { request: () => {} },
    checkingFeeds: false,
    document: { hidden: false, addEventListener: () => {} },
    fetch() {
      const response = Promise.withResolvers<Response>();
      responses.push(response);
      return response.promise;
    },
    signedIn: true,
    window: {
      addEventListener: () => {},
      clearTimeout: (id: number) => timers.delete(id),
      setTimeout(callback: () => void, delay: number) {
        timers.set(++timerId, { callback, delay });
        return timerId;
      },
    },
  };
  const { outputText } = ts.transpileModule(
    source.slice(effect.start, effect.end),
    { compilerOptions: { target: ts.ScriptTarget.ESNext } },
  );
  runInNewContext(outputText, context);

  function fireTimer(delay: number) {
    const timer = [...timers.entries()].find(([, timer]) =>
      timer.delay === delay
    );
    assert.ok(timer);
    timers.delete(timer[0]);
    timer[1].callback();
  }

  assert.equal(context.checkingFeeds, false);
  for (let batch = 0; batch < 3; batch++) {
    assert.equal(responses.length, batch + 1);
    fireTimer(200);
    assert.equal(context.checkingFeeds, true);
    const more = batch < 2;
    responses[batch].resolve(
      Response.json({ more, checked: 1, subscribed: true }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(context.checkingFeeds, more);
    if (more) {
      fireTimer(1500);
      assert.equal(context.checkingFeeds, true);
    }
  }
  assert.deepEqual([...timers.values()].map(({ delay }) => delay), [120_000]);
});
