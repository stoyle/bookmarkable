import { dev } from "$app/env";
import { error } from "@sveltejs/kit";
import { authOrigin } from "./accounts.ts";
import { mcpClients } from "./mcp-auth.ts";

export function mcpOrigin(url: URL) {
  if (!mcpClients() || authOrigin(dev, url) !== url.origin) {
    error(404, "MCP unavailable.");
  }
  return url.origin;
}
