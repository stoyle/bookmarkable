import { z } from "zod";
import {
  assistantPermissions,
  requiredRead,
  scopes,
} from "../assistant-permissions.ts";

const toolScopes = new Map<string, string>([
  ["library_statistics", "read"],
  ["review_duplicate_links", "read"],
  ["search_bookmarks", "read"],
  ["list_read_later", "read"],
  ["get_bookmark", "read"],
  ["list_highlights", "read"],
  ["list_tags", "read"],
  ["list_collections", "read"],
  ["create_collection", "collections"],
  ["update_collection", "collections"],
  ["reorder_collection", "collections"],
  ["delete_collection", "collections"],
  ["move_bookmarks", "collections"],
  ["review_broken_links", "read"],
  ["review_private_links", "read"],
  ["save_bookmark", "save"],
  ["update_bookmark_tags", "organize"],
  ["trash_broken_links", "cleanup"],
  ["restore_bookmark", "cleanup"],
  ["trash_private_link", "private-cleanup"],
  ["list_feeds", "feeds-read"],
  ["list_feed_items", "feeds-read"],
  ["search_feed_items", "feeds-read"],
  ["get_feed_item", "feeds-read"],
  ["save_feed_item", "feed-save"],
  ["set_feed_items_read", "feed-status"],
]);

export const accessRequest = z.array(z.enum(scopes)).min(1).max(scopes.length);

export function accessGuide(origin: string, granted: string[]) {
  return {
    granted,
    manage: origin + "/connecting-ai#assistants",
    permissions: assistantPermissions.map(({ scope, label }) => ({
      scope,
      label,
      requires: requiredRead(scope),
      enabled: granted.includes(scope),
    })),
    instructions:
      "Explain missing permissions and give the user the manage link. Do not switch to computer use, a browser or another API. Only if the user asks for more access, call connection_access with request set to the needed scopes. If authorization is unavailable or declined, stop. If the client reports insufficient scope, have the user reconnect in their assistant and approve the permissions in Bookmarkable.",
  };
}

const toolCall = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number()]),
  method: z.literal("tools/call"),
  params: z.object({ name: z.string(), arguments: z.unknown().optional() }),
});

// Only inspect bounded, authenticated requests. Leave malformed or unknown
// operations to the SDK. No scope or tool name from the wire enters a header.
export function scopeChallenge(
  body: string,
  granted: string[],
  origin: string,
) {
  let input: unknown;
  try {
    input = JSON.parse(body);
  } catch {
    return;
  }
  const call = toolCall.safeParse(input);
  if (!call.success) return;
  const params = call.data.params;
  const scope = toolScopes.get(params.name);
  const requested = scope
    ? [scope]
    : params.name === "connection_access"
      ? z.strictObject({ request: accessRequest }).safeParse(params.arguments)
          .data?.request
      : undefined;
  if (!requested || requested.every((s) => granted.includes(s))) return;
  const required = scopes.filter(
    (s) =>
      requested.includes(s) || requested.some((v) => requiredRead(v) === s),
  );
  const metadata = origin + "/.well-known/oauth-protected-resource/mcp";
  return Response.json(
    {
      error: "insufficient_scope",
      scope: required.join(" "),
      manage: origin + "/connecting-ai#assistants",
      error_description:
        "Stop and ask the user to reconnect with the required permissions. Do not switch to browser or computer automation.",
    },
    {
      status: 403,
      headers: {
        "WWW-Authenticate": `Bearer error="insufficient_scope", scope="${required.join(
          " ",
        )}", resource_metadata="${metadata}"`,
        "Cache-Control": "no-store",
      },
    },
  );
}
