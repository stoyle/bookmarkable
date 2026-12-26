import { domainToASCII } from "node:url";
import type { PoolClient } from "pg";
import { z } from "zod";
import { bookmarkUrl } from "../bookmark-input.ts";
import { liveProgressVersion } from "../reading-progress.ts";
import type { Account } from "./accounts.ts";
import { database } from "./db.ts";
import { normalizeHostname, parseDomainFeed } from "./domain-feeds.ts";
import { libraryQuery, withLibraryWrite } from "./library-db.ts";

export const copyTarget = z
  .string()
  .trim()
  .min(1)
  .max(4096)
  .transform((input, ctx) => {
    if (/^https?:\/\//i.test(input)) {
      const parsed = bookmarkUrl.safeParse(input);
      if (parsed.success) {
        const url = new URL(parsed.data);
        const host = normalizeHostname(url.hostname);
        if (host) {
          url.hostname = host;
          url.hash = "";
          return url.href;
        }
      }
    } else if (!/[\s/\\:*@%?#]/.test(input)) {
      const host = normalizeHostname(domainToASCII(input));
      if (parseDomainFeed(host).has(host)) return host;
    }
    ctx.addIssue({
      code: "custom",
      message: "Enter a domain or a full HTTP or HTTPS article URL.",
    });
    return z.NEVER;
  });

const hasArticle =
  "(latest_version IS NOT NULL OR capture_state IN ('pending','fetching'))";
const hasCopy = `(${hasArticle} OR feed_snapshot IS NOT NULL)`;
const articleMatches = `(copy_matches(b.url, $1) OR EXISTS (
  SELECT FROM bookmark_versions v WHERE v.bookmark_id = b.id
    AND copy_matches(v.metadata->>'capturedUrl', $1)
))`;
const publisherScope = `${hasCopy} AND (${articleMatches} OR
   copy_matches(feed_snapshot->>'feed_url', $1) OR
   copy_matches(feed_snapshot->>'effective_url', $1))`;

// Bind confirmations to the actual set of bookmark IDs, even if one article
// is replaced with another between page load and confirmation.
const stamp = "coalesce(bit_xor(hashtextextended(id::text, 0)), 0)::text";
interface Selection {
  count: number;
  stamp: string;
}
export async function libraryCleanupSummary() {
  const {
    rows: [result],
  } = await libraryQuery<Selection & { copies: number; copy_stamp: string }>(
    `SELECT count(*)::int AS count, ${stamp} AS stamp,
       count(*) FILTER (WHERE ${hasCopy})::int AS copies,
       coalesce(bit_xor(hashtextextended(id::text, 0)) FILTER (WHERE ${hasCopy}), 0)::text AS copy_stamp
     FROM bookmarks`,
  );
  return result;
}

export async function deleteSavedArticles(expected: string) {
  const result = await libraryQuery(
    `WITH locked AS MATERIALIZED (
       SELECT id FROM bookmarks WHERE owner_id = library_user_id() ORDER BY id FOR UPDATE
     )
     DELETE FROM bookmarks b USING locked
     WHERE b.id = locked.id AND b.owner_id = library_user_id()
       AND (SELECT ${stamp} FROM locked) = $1`,
    [expected],
  );
  return result.rowCount ?? 0;
}

async function clearCopies(
  client: PoolClient,
  expected: string,
  target?: string,
) {
  // Keep the locked selection in Postgres, including for large imports.
  await client.query(
    `CREATE TEMP TABLE copy_cleanup ON COMMIT DROP AS
     SELECT id, ${target === undefined ? hasArticle : `${hasArticle} AND ${articleMatches}`} AS clear_article
     FROM bookmarks b WHERE ${
       target === undefined
         ? "owner_id = library_user_id() AND " + hasCopy
         : publisherScope
     }
     ORDER BY id FOR UPDATE`,
    target === undefined ? [] : [target],
  );
  const {
    rows: [selection],
  } = await client.query<Selection>(
    `SELECT count(*)::int AS count, ${stamp} AS stamp FROM copy_cleanup`,
  );
  if (selection.stamp !== expected) return null;
  if (!selection.count) return 0;
  // A match on the feed alone must leave a different publisher's article intact.
  await client.query(`UPDATE bookmarks SET feed_snapshot = NULL
    WHERE feed_snapshot IS NOT NULL AND id IN (SELECT id FROM copy_cleanup)`);
  await client.query("DELETE FROM copy_cleanup WHERE NOT clear_article");
  await client.query(`UPDATE bookmark_highlights SET version = NULL,
      start_offset = NULL, end_offset = NULL, detached = true
    WHERE version IS NOT NULL AND bookmark_id IN (SELECT id FROM copy_cleanup)`);
  await client.query(
    `UPDATE jobs SET state = 'failed', claim_id = NULL, finished_at = now(),
      error_code = 'copies_cleared'
    WHERE bookmark_id IN (SELECT id FROM copy_cleanup)
      AND type = 'article_capture' AND state IN ('queued','running')`,
  );
  // Avoid queuing a new metadata download for every removed version.
  await client.query(
    `UPDATE bookmarks SET capture_state = 'live', latest_version = NULL,
      last_removed_version = greatest(last_removed_version, latest_version, 0),
      claim_id = NULL, claimed_at = NULL, import_capture = false,
      link_metadata = coalesce(link_metadata, '{}'::jsonb),
      article_text = NULL, byline = NULL, excerpt = NULL, thumbnail_url = NULL,
      last_checked_at = NULL, last_check_changed = NULL
    WHERE id IN (SELECT id FROM copy_cleanup)`,
  );
  await client.query(
    "DELETE FROM bookmark_versions WHERE bookmark_id IN (SELECT id FROM copy_cleanup)",
  );
  await client.query(
    "DELETE FROM reading_progress WHERE version <> $1 AND bookmark_id IN (SELECT id FROM copy_cleanup)",
    [liveProgressVersion],
  );
  return selection.count;
}

export function clearLibraryCopies(expected: string) {
  return withLibraryWrite((client) => clearCopies(client, expected));
}

export async function listCopyBlocks(admin: Account) {
  if (admin.role !== "admin" || !admin.recent) return [];
  const { rows } = await database().query<{ id: string; target: string }>(
    "SELECT id, target FROM copy_blocks ORDER BY target",
  );
  return rows;
}

type Admin = Pick<Account, "id" | "role" | "recent">;
async function asAdmin<T>(
  admin: Admin,
  run: (client: PoolClient) => Promise<T>,
) {
  if (admin.role !== "admin" || !admin.recent) return null;
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const active = await client.query(
      "SELECT FROM app_users WHERE id=$1 AND role='admin' AND disabled_at IS NULL FOR SHARE",
      [admin.id],
    );
    const result = active.rowCount ? await run(client) : null;
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export function previewPublisherCopies(admin: Admin, target: string) {
  const address = copyTarget.parse(target);
  return asAdmin(admin, async (client) => {
    const {
      rows: [selection],
    } = await client.query<Selection & { blocked: boolean }>(
      `SELECT count(*)::int AS count, ${stamp} AS stamp,
         EXISTS (SELECT FROM copy_blocks WHERE target = $1) AS blocked
       FROM bookmarks b WHERE ${publisherScope}`,
      [address],
    );
    return { ...selection, target: address };
  });
}

export function clearPublisherCopies(
  admin: Admin,
  target: string,
  expected: string,
  block: boolean,
) {
  const address = copyTarget.parse(target);
  return asAdmin(admin, async (client) => {
    // Serialize policy edits with the final storage check, never with network I/O.
    await client.query("LOCK TABLE copy_blocks IN SHARE ROW EXCLUSIVE MODE");
    const count = await clearCopies(client, expected, address);
    if (count !== null && block) {
      await client.query(
        "INSERT INTO copy_blocks (target) VALUES ($1) ON CONFLICT DO NOTHING",
        [address],
      );
    }
    return count;
  });
}

export function removeCopyBlock(admin: Admin, id: string) {
  return asAdmin(admin, async (client) => {
    const result = await client.query("DELETE FROM copy_blocks WHERE id = $1", [
      id,
    ]);
    return result.rowCount === 1;
  });
}
