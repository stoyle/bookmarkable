import { building } from "$app/env";
import { env } from "node:process";
import { purgeExpiredTrash } from "#lib/server/bookmarks.ts";
import { captureNext } from "#lib/server/capture.ts";
import type { Handle } from "@sveltejs/kit/hooks";

function cleanupTrash() {
  void purgeExpiredTrash().catch((error) =>
    console.error("Trash cleanup failed:", error)
  );
}

export function init() {
  if (!building && env.DATABASE_URL) {
    const timer = setInterval(captureNext, 3000);
    cleanupTrash();
    const trashTimer = setInterval(cleanupTrash, 60_000);
    import.meta.hot?.dispose(() => {
      clearInterval(timer);
      clearInterval(trashTimer);
    });
  }
}

export const handle: Handle = async ({ event, resolve }) => {
  const response = await resolve(event);
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("Cache-Control", "private, no-store");
  return response;
};
