import { shareCapturePrefix } from "#lib/capture-link.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ url }) => ({
  prefix: shareCapturePrefix(url.origin),
  loopback: ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname),
});
