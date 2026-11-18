import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = ({ locals }) => ({
  signedIn: Boolean(locals.account),
  isAdmin: locals.account?.role === "admin",
});
