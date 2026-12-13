import { dev } from "$app/env";
import { error } from "@sveltejs/kit";
import { assistantSetup } from "#lib/server/assistant-setup.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals, url }) => {
  if (locals.account?.role !== "admin") error(404, "Page not found.");
  return { setup: assistantSetup(url, dev) };
};
