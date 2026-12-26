import { error, fail, redirect } from "@sveltejs/kit";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { parseFeedHideDraft, readFeedHideDraft } from "#lib/feed-hide-rules.ts";
import { listFeedFolders } from "#lib/server/feed-folders.ts";
import {
  feedHideRuleLimit,
  listFeedHideRules,
  previewFeedHideRule,
  removeFeedHideRule,
  saveFeedHideRule,
  setFeedHideRuleEnabled,
} from "#lib/server/feed-hide-rules.ts";
import { findFeedItem, listFeedSubscriptions } from "#lib/server/feeds.ts";
import { withLibraryRead } from "#lib/server/library-db.ts";
import { requestSlots } from "#lib/server/request-slots.ts";
import type { Actions, PageServerLoad } from "./$types";

const previewSlot = requestSlots(2);

export const load: PageServerLoad = ({ depends, url }) => {
  depends("app:feeds");
  const id = bookmarkId.safeParse(url.searchParams.get("rule")).data;
  const feed = bookmarkId.safeParse(url.searchParams.get("feed")).data;
  const item = bookmarkId.safeParse(url.searchParams.get("item")).data;

  return withLibraryRead(async () => {
    const rules = await listFeedHideRules();
    const editing = id ? rules.find((rule) => rule.id === id) : undefined;
    if (id && !editing) error(404, "Hide rule not found.");
    const feeds = await listFeedSubscriptions();
    const folders = await listFeedFolders();
    const currentFeed = feeds.find((source) => source.id === feed);
    const example = !editing && item ? await findFeedItem(item) : undefined;
    return {
      rules,
      feeds: feeds.map(({ id, title, url }) => ({
        id,
        name: title || url,
        url,
      })),
      folders,
      editing: editing?.id ?? null,
      draft: {
        name: editing?.name ?? "",
        terms: editing?.expression ?? editing?.terms.join("\n") ?? "",
        boolean: editing ? editing.expression !== null : true,
        scopes: editing
          ? editing.feed_ids === null
            ? ["all"]
            : [
                ...editing.feed_ids.map((id) => `feed:${id}`),
                ...(editing.folder_ids ?? []).map((id) => `folder:${id}`),
              ]
          : currentFeed
            ? [`feed:${currentFeed.id}`]
            : ["all"],
        titleOnly: editing?.title_only ?? false,
        expiresOn: editing?.expires_on ?? "",
      },
      creating:
        url.searchParams.get("new") === "1" || Boolean(editing || currentFeed),
      example: example?.title ?? null,
    };
  });
};

export const actions: Actions = {
  preview: async ({ request, locals }) => {
    const draft = readFeedHideDraft(await request.formData());
    const rule = parseFeedHideDraft(draft);
    if ("error" in rule) return fail(400, { draft, error: rule.error });
    if (!locals.account) {
      return fail(401, { draft, error: "Sign in to preview hide rules." });
    }
    const release = previewSlot(locals.account.id);
    if (!release) {
      return fail(429, {
        draft,
        error: "A preview is already running. Try again shortly.",
      });
    }
    try {
      const preview = await previewFeedHideRule(rule, draft.titleOnly);
      if (!preview.valid) {
        return fail(400, {
          draft,
          error: "Choose a feed or folder you follow.",
        });
      }
      return { draft, preview };
    } finally {
      release();
    }
  },
  save: async ({ request, url }) => {
    const fields = await request.formData();
    const draft = readFeedHideDraft(fields);
    const rule = parseFeedHideDraft(draft);
    if ("error" in rule) return fail(400, { draft, error: rule.error });
    const edit = url.searchParams.get("rule");
    const id = bookmarkId.safeParse(edit).data;
    if (edit && !id) return fail(404, { draft, error: "Hide rule not found." });
    const zone = fields.get("timeZone");
    const result = await saveFeedHideRule(
      id ?? null,
      draft,
      rule,
      typeof zone === "string" ? zone : null,
    );
    if (result === "scope") {
      return fail(400, { draft, error: "Choose a feed or folder you follow." });
    }
    if (result === "limit") {
      return fail(409, {
        draft,
        error: `You can have up to ${feedHideRuleLimit} hide rules.`,
      });
    }
    if (result === "missing") {
      return fail(404, { draft, error: "Hide rule not found." });
    }
    redirect(303, "/feeds/rules");
  },
  toggle: async ({ request }) => {
    const fields = await request.formData();
    const id = bookmarkId.safeParse(fields.get("id"));
    const enabled = fields.get("enabled");
    if (!id.success || (enabled !== "on" && enabled !== "off")) {
      return fail(400, { error: "Choose a hide rule." });
    }
    if (!(await setFeedHideRuleEnabled(id.data, enabled === "on"))) {
      return fail(404, { error: "Hide rule not found." });
    }
    return {
      message: enabled === "on" ? "Hide rule enabled." : "Hide rule paused.",
    };
  },
  remove: async ({ request }) => {
    const id = bookmarkId.safeParse((await request.formData()).get("id"));
    if (!id.success || !(await removeFeedHideRule(id.data))) {
      return fail(404, { error: "Hide rule not found." });
    }
    return { message: "Hide rule removed." };
  },
};
