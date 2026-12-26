import { dev } from "$app/env";
import { error, fail, redirect } from "@sveltejs/kit";
import { z } from "zod";
import { assistantSetup } from "#lib/server/assistant-setup.ts";
import { connections, restrictConnection } from "#lib/server/mcp-auth.ts";
import { scopes } from "#lib/assistant-permissions.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ url, locals }) => ({
  setup: assistantSetup(url, dev),
  developmentSession: Boolean(locals.account?.development),
  assistants: locals.account?.sessionId
    ? await connections(locals.account.id)
    : [],
});

export const actions = {
  restrict: async ({ request, locals, url }) => {
    const account = locals.account;
    if (!account?.sessionId || request.headers.get("origin") !== url.origin) {
      error(403, "Sign in first.");
    }
    const form = await request.formData();
    const id = z.uuid().safeParse(form.get("connection"));
    const previous = form.get("previous");
    const selected = z
      .array(z.enum(scopes))
      .max(scopes.length)
      .safeParse(form.getAll("scope"));
    if (!id.success || typeof previous !== "string" || !selected.success) {
      error(400, "Invalid permission selection.");
    }
    if (
      !(await restrictConnection(account.id, id.data, previous, selected.data))
    ) {
      return fail(409, {
        message:
          "Permissions could not be reduced. Check the current connection and reconnect to add access.",
      });
    }
    redirect(303, "/connecting-ai#assistants");
  },
} satisfies Actions;
