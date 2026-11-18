import { building } from "$app/env";
import process, { env } from "node:process";
import { clearInterval, setInterval } from "node:timers";
import { purgeExpiredTrash } from "#lib/server/bookmarks.ts";
import { captureNext } from "#lib/server/capture.ts";
import type { Handle } from "@sveltejs/kit/hooks";

function cleanupTrash() {
  void purgeExpiredTrash().catch((error) =>
    console.error("Trash cleanup failed:", error)
  );
}

// Vite can reload the server module graph without disposing the old hooks.
const runtime = globalThis as typeof globalThis & {
  bookmarkableStopWorkers?: () => void;
};

export function init() {
  if (building || !env.DATABASE_URL) return;
  runtime.bookmarkableStopWorkers?.();
  const captureTimer = setInterval(captureNext, 3000);
  cleanupTrash();
  const trashTimer = setInterval(cleanupTrash, 60_000);
  captureTimer.unref();
  trashTimer.unref();
  function stop() {
    process.removeListener("sveltekit:shutdown", stop);
    clearInterval(captureTimer);
    clearInterval(trashTimer);
    if (runtime.bookmarkableStopWorkers === stop) {
      delete runtime.bookmarkableStopWorkers;
    }
  }
  runtime.bookmarkableStopWorkers = stop;
  process.once("sveltekit:shutdown", stop);
  import.meta.hot?.dispose(stop);
}

export const handle: Handle = async ({ event, resolve }) => {
  const response = await resolve(event);
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("Cache-Control", "private, no-store");
  return response;
};
