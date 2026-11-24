import type { FeedHideDraft } from "../feed-hide-rules.ts";
import { parseFeedHideDraft } from "../feed-hide-rules.ts";
import { feedDay } from "./feed-day.ts";
import { libraryQuery, withLibraryWrite } from "./library-db.ts";

export const feedHideRuleLimit = 24;

export function listFeedHideRules() {
  return libraryQuery<{
    id: string;
    name: string;
    terms: string[];
    expression: string | null;
    title_only: boolean;
    enabled: boolean;
    feed_ids: string[] | null;
    folder_ids: string[] | null;
    expires_on: string | null;
    expired: boolean;
  }>(
    `SELECT id, name, terms, expression, title_only, enabled, feed_ids, folder_ids, expires_on::text,
       coalesce(expires_at <= now(), false) AS expired
     FROM feed_hide_rules ORDER BY lower(name), id`,
  ).then(({ rows }) => rows);
}

const validScope = `NOT EXISTS (SELECT FROM unnest($1::uuid[]) AS chosen(id)
     WHERE NOT EXISTS (SELECT FROM feed_subscriptions WHERE id = chosen.id))
   AND NOT EXISTS (SELECT FROM unnest($2::uuid[]) AS chosen(id)
     WHERE NOT EXISTS (SELECT FROM feed_folders WHERE id = chosen.id))`;

type ValidRule = Exclude<
  ReturnType<typeof parseFeedHideDraft>,
  { error: string }
>;

export async function previewFeedHideRule(rule: ValidRule, titleOnly: boolean) {
  const { rows: [result] } = await libraryQuery<{
    valid: boolean;
    count: number;
    unread: number;
    alreadyHidden: number;
    examples: {
      id: string;
      title: string;
      feed: string;
      term: string | null;
    }[];
  }>(
    `WITH matches AS MATERIALIZED (
       SELECT i.id, i.title, i.hide_title, i.hide_summary, i.read_at,
         coalesce(nullif(f.title, ''), f.url) AS feed,
         coalesce(i.published_at, i.discovered_at) AS displayed_at
       FROM feed_items i JOIN feed_subscriptions f ON i.feed_id = f.id
       CROSS JOIN (SELECT coalesce(feed_hide_boolean_query($3::text[], $5::smallint[]), feed_hide_query($3::text[])) AS query) AS config
       WHERE NOT i.keep_visible AND ($1::uuid[] IS NULL OR i.feed_id = ANY($1) OR f.folder_id = ANY($2::uuid[]))
         AND (CASE WHEN $4::boolean THEN i.hide_title @@ config.query
                   WHEN $5::smallint[] IS NOT NULL THEN i.hide_text @@ config.query
                   ELSE i.hide_title @@ config.query OR i.hide_summary @@ config.query END)
     ), samples AS (
       SELECT * FROM matches ORDER BY displayed_at DESC, id DESC LIMIT 8
     )
     SELECT ${validScope} AS valid,
       (SELECT count(*)::int FROM matches) AS count,
       (SELECT count(*)::int FROM matches WHERE read_at IS NULL) AS unread,
       (SELECT count(*)::int FROM matches m
        WHERE EXISTS (SELECT FROM feed_item_hides WHERE item_id = m.id)) AS "alreadyHidden",
       coalesce((SELECT json_agg(json_build_object(
         'id', s.id, 'title', s.title, 'feed', s.feed, 'term', CASE WHEN $5 IS NULL THEN (
           SELECT term FROM unnest($3::text[]) WITH ORDINALITY AS terms(term, sequence)
           CROSS JOIN LATERAL (SELECT phraseto_tsquery('simple', feed_hide_words(term)) AS query) AS pattern
           WHERE s.hide_title @@ pattern.query OR (NOT $4::boolean AND s.hide_summary @@ pattern.query)
           ORDER BY sequence LIMIT 1
         ) END) ORDER BY s.displayed_at DESC, s.id DESC) FROM samples s), '[]'::json) AS examples`,
    [rule.feedIds, rule.folderIds, rule.terms, titleOnly, rule.logic],
  );
  return result;
}

export function saveFeedHideRule(
  id: string | null,
  draft: FeedHideDraft,
  rule: ValidRule,
  timeZone: string | null,
) {
  const expiresAt = draft.expiresOn
    ? Temporal.PlainDate.from(draft.expiresOn).add({ days: 1 })
      .toZonedDateTime(feedDay(timeZone).zone).toInstant().toString()
    : null;
  const values = [
    rule.feedIds,
    rule.folderIds,
    draft.name,
    rule.terms,
    draft.titleOnly,
    draft.expiresOn || null,
    expiresAt,
    rule.logic ? draft.terms.trim() : null,
    rule.logic,
  ];
  return withLibraryWrite(async (client) => {
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('feed-hide-rules:' || library_user_id()::text, 0))",
    );
    const { rows: [scope] } = await client.query<{ valid: boolean }>(
      `SELECT ${validScope} AS valid`,
      [rule.feedIds, rule.folderIds],
    );
    if (!scope.valid) return "scope";
    if (id) {
      const { rowCount } = await client.query(
        `UPDATE feed_hide_rules SET feed_ids = $1, folder_ids = $2, name = $3, terms = $4,
           title_only = $5, expires_on = $6, expires_at = $7, expression = $8, logic = $9 WHERE id = $10`,
        [...values, id],
      );
      return rowCount ? "saved" : "missing";
    }
    const { rowCount } = await client.query(
      `INSERT INTO feed_hide_rules (feed_ids, folder_ids, name, terms, title_only, expires_on, expires_at, expression, logic)
       SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9
       WHERE (SELECT count(*) FROM feed_hide_rules) < $10`,
      [...values, feedHideRuleLimit],
    );
    return rowCount ? "saved" : "limit";
  });
}

export async function setFeedHideRuleEnabled(id: string, enabled: boolean) {
  const { rowCount } = await libraryQuery(
    "UPDATE feed_hide_rules SET enabled = $2 WHERE id = $1",
    [id, enabled],
  );
  return rowCount === 1;
}

export async function removeFeedHideRule(id: string) {
  const { rowCount } = await libraryQuery(
    "DELETE FROM feed_hide_rules WHERE id = $1",
    [id],
  );
  return rowCount === 1;
}

export async function keepFeedItemVisible(id: string, keepVisible: boolean) {
  const { rowCount } = await libraryQuery(
    "UPDATE feed_items SET keep_visible = $2 WHERE id = $1",
    [id, keepVisible],
  );
  return rowCount === 1;
}
