import type { IncomingMessage } from "node:http";
import process from "node:process";

const { server } = await import(new URL("./index.js", import.meta.url).href);
if (process.env.MCP_CLIENTS || process.env.MCP_ENABLED === "true") {
  // SvelteKit rejects originless form POSTs before routing. OAuth exchanges
  // use form encoding without browser credentials. Isolate this one endpoint
  // without changing CSRF protection on any browser route.
  server.prependListener("request", (req: IncomingMessage) => {
    if (
      req.method === "POST" &&
      req.url === "/oauth/token" &&
      req.headers.origin === undefined &&
      req.headers.cookie === undefined &&
      req.headers["content-type"]?.split(";")[0].trim().toLowerCase() ===
        "application/x-www-form-urlencoded"
    ) {
      req.headers["content-type"] = "application/oauth-token";
    }
  });
}
