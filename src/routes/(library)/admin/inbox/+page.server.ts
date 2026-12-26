import { error, fail } from "@sveltejs/kit";
import { z } from "zod";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { contactInbox, updateContact } from "#lib/server/contact-messages.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, url }) => {
  if (locals.account?.role !== "admin") error(404, "Page not found.");
  const page = z.coerce
    .number()
    .int()
    .min(1)
    .max(10_000)
    .catch(1)
    .parse(url.searchParams.get("page"));
  return { page, ...(await contactInbox(page)) };
};

export const actions: Actions = {
  default: async ({ locals, request }) => {
    if (locals.account?.role !== "admin") error(404, "Page not found.");
    const data = await request.formData();
    const id = bookmarkId.safeParse(data.get("id"));
    const operation = z
      .enum(["read", "unread", "delete"])
      .safeParse(data.get("operation"));
    if (!id.success || !operation.success) {
      return fail(400, { error: "Choose a message and an action." });
    }
    await updateContact(id.data, operation.data);
    return {
      notice:
        operation.data === "delete"
          ? "Message deleted."
          : operation.data === "read"
            ? "Marked as read."
            : "Marked as unread.",
    };
  },
};
