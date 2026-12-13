import { dev } from "$app/env";
import { assistantSetup } from "#lib/server/assistant-setup.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ url, locals }) => ({
  setup: assistantSetup(url, dev),
  developmentSession: Boolean(locals.account?.development),
});
