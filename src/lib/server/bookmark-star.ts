import { fail, type RequestEvent } from "@sveltejs/kit";
import { bookmarkId } from "../bookmark-input.ts";
import { setStarred } from "./bookmarks.ts";

export async function starBookmark({ request }: Pick<RequestEvent, "request">) {
  const fields = await request.formData();
  const id = bookmarkId.safeParse(fields.get("id"));
  const value = fields.get("starred");
  if (!id.success || (value !== "true" && value !== "false")) {
    return fail(400, { error: "Choose a bookmark and star status." });
  }
  const starred = value === "true";
  if (!(await setStarred(id.data, starred))) {
    return fail(404, { error: "Bookmark not found." });
  }
  return { message: starred ? "Starred." : "Star removed." };
}
