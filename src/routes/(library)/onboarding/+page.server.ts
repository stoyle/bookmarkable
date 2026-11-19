import { error, redirect } from "@sveltejs/kit";
import { tourStep } from "#lib/onboarding.ts";
import { dismissOnboarding } from "#lib/server/accounts.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ url }) => ({
  step: tourStep(url.searchParams.get("step")),
  replay: url.searchParams.get("replay") === "1",
});

export const actions: Actions = {
  default: async ({ locals, url }) => {
    const account = locals.account;
    if (!account) error(401, "Sign in to Bookmarkable.");
    if (account.onboardingPending && !account.development) {
      await dismissOnboarding(account.id);
    }
    redirect(303, url.searchParams.get("replay") === "1" ? "/account" : "/");
  },
};
