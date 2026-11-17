import { building } from "$app/env";
import { env } from "node:process";
import { captureNext } from "#lib/server/capture.ts";
import type { Handle } from "@sveltejs/kit/hooks";

export function init() {
  if (!building && env.DATABASE_URL) {
    const timer = setInterval(captureNext, 3000);
    import.meta.hot?.dispose(() => clearInterval(timer));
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
