import { Buffer } from "node:buffer";
import { fail } from "@sveltejs/kit";
import { opmlFileError } from "#lib/import-file.ts";
import { parseOpml } from "#lib/server/feed-format.ts";
import {
  feedValidationSlot,
  validateOpmlFeeds,
} from "#lib/server/feed-validation.ts";
import {
  feedSubscriptionLimit,
  followedFeedUrls,
  subscribeToFeeds,
} from "#lib/server/feeds.ts";
import type { Actions } from "./$types";

export const actions: Actions = {
  importOpml: async ({ request, locals }) => {
    const files = (await request.formData().catch(() => null))?.getAll("file");
    const file = files?.[0];
    if (files?.length !== 1 || !(file instanceof File)) {
      return fail(400, { error: "Choose one OPML file." });
    }
    const invalid = opmlFileError(file);
    if (invalid) {
      return fail(invalid.status, { error: invalid.message });
    }
    let list: ReturnType<typeof parseOpml>;
    try {
      list = parseOpml(Buffer.from(await file.arrayBuffer()));
    } catch {
      return fail(400, { error: "Could not read this OPML file." });
    }
    if (!list.feeds.length) {
      return fail(400, {
        error: "The OPML file contains no valid feed URLs.",
      });
    }
    if (!locals.account) {
      return fail(401, { error: "Sign in to import feeds." });
    }
    const known = await followedFeedUrls();
    const fresh = list.feeds.filter(({ url }) => !known.has(url));
    const slots = Math.max(0, feedSubscriptionLimit - known.size);
    const release = feedValidationSlot(locals.account.id);
    if (!release) {
      return fail(429, {
        error: "Feed verification is busy. Try again shortly.",
      });
    }
    let validation: Awaited<ReturnType<typeof validateOpmlFeeds>>;
    try {
      validation = await validateOpmlFeeds(
        fresh,
        AbortSignal.any([request.signal, AbortSignal.timeout(40_000)]),
        slots,
      );
    } finally {
      release();
    }
    const { verified, issues, unchecked } = validation;
    const { inserted, existing, overLimit } = await subscribeToFeeds(verified);
    const duplicates =
      existing + list.repeated + list.feeds.length - fresh.length;
    const timeLimit = verified.length < slots ? unchecked : 0;
    const full = overLimit + unchecked - timeLimit;
    const skipped = [
      duplicates ? `${duplicates} already followed or repeated` : "",
      list.invalid ? `${list.invalid} with invalid URLs` : "",
      issues.length ? `${issues.length} could not be verified` : "",
      timeLimit ? `${timeLimit} not checked before verification timed out` : "",
      full ? `${full} over the ${feedSubscriptionLimit}-feed limit` : "",
    ].filter(Boolean);
    return {
      message:
        `Imported ${inserted.length} ${
          inserted.length === 1 ? "feed" : "feeds"
        }.` + (skipped.length ? ` Skipped ${skipped.join(", ")}.` : ""),
      issues,
    };
  },
};
