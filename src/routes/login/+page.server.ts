import { dev } from "$app/env";
import { redirect } from "@sveltejs/kit";
import { loopbackHosts, passkeyOrigin } from "#lib/server/accounts.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ url }) => {
  if (dev && loopbackHosts.includes(url.hostname)) {
    const origin = passkeyOrigin(dev, url);
    if (origin !== url.origin) {
      // A top-level redirect inherits the invite or bookmarklet fragment.
      redirect(307, origin + url.pathname + url.search, { external: [origin] });
    }
  }
};
