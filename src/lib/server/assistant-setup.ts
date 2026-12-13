import { authOrigin, loopbackHosts } from "./accounts.ts";
import { mcpClients, userChoiceEnabled } from "./mcp-auth.ts";

export function assistantSetup(url: URL, development: boolean) {
  try {
    const clients = mcpClients();
    const origin = authOrigin(development, url);
    if (origin === url.origin) {
      if (!clients) return { status: "disabled" as const, origin };
      return {
        automatic: userChoiceEnabled(),
        origin,
        status: "configured" as const,
        endpoint: origin + "/mcp",
        local: loopbackHosts.includes(url.hostname),
        // A callback path or query may contain installation-specific values.
        clients: Array.from(
          clients,
          ([value, callback]) => ({
            value,
            label: value,
            origin: new URL(callback).origin,
          }),
        ),
      };
    }
  } catch {
    // Keep the guide available without exposing invalid configuration values.
  }
  return { status: "invalid" as const };
}
