import { dev } from "$app/env";
import { error } from "@sveltejs/kit";
import { authOrigin } from "#lib/server/accounts.ts";
import { extensionArchive } from "#lib/server/browser-extension.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ url, params, fetch }) => {
  const browser = params.browser;
  if (browser !== "chromium" && browser !== "firefox")
    error(404, "Unknown browser.");
  const origin = authOrigin(dev, url);
  if (origin !== url.origin)
    error(400, "Download from your Bookmarkable address.");
  const icon = await fetch("/favicon.png");
  if (!icon.ok) error(500, "Extension icon unavailable.");
  const archive = extensionArchive(
    origin,
    browser,
    new Uint8Array(await icon.arrayBuffer()),
  );
  return new Response(new Uint8Array(archive), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="bookmarkable-${browser}.zip"`,
      "Cache-Control": "private, no-store",
    },
  });
};
