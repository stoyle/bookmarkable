import { duplicateKey } from "../library-health.ts";
import { bookmarkDigest } from "./bookmarks.ts";
import { libraryQuery, withLibraryRead } from "./library-db.ts";

export async function libraryStatistics() {
  const {
    rows: [summary],
  } = await libraryQuery(`
    WITH active AS MATERIALIZED (
      SELECT domain,tags,saved_at,read_at,starred,capture_state,latest_version,added_via
      FROM bookmarks WHERE trashed_at IS NULL
    ), hosts AS (
      SELECT domain,count(*)::int AS count FROM active GROUP BY domain ORDER BY count DESC,domain LIMIT 10
    ), labels AS (
      SELECT tag,count(*)::int AS count FROM active CROSS JOIN LATERAL unnest(tags) tag
      GROUP BY tag ORDER BY count DESC,tag LIMIT 10
    )
    SELECT count(*)::int AS total,
      count(*) FILTER(WHERE read_at IS NULL)::int AS unread,
      count(*) FILTER(WHERE read_at IS NOT NULL)::int AS read,
      count(*) FILTER(WHERE read_at >= now()-interval '30 days')::int AS read_last_30_days,
      count(*) FILTER(WHERE saved_at >= now()-interval '30 days')::int AS saved_last_30_days,
      count(*) FILTER(WHERE starred)::int AS starred,
      count(*) FILTER(WHERE added_via='import')::int AS imported,
      count(*) FILTER(WHERE cardinality(tags)=0)::int AS untagged,
      count(*) FILTER(WHERE latest_version IS NOT NULL)::int AS saved_copies,
      count(*) FILTER(WHERE capture_state='unavailable')::int AS unavailable,
      count(DISTINCT domain)::int AS domains,
      coalesce((SELECT json_agg(hosts ORDER BY count DESC, domain) FROM hosts),'[]') AS top_domains,
      coalesce((SELECT json_agg(labels ORDER BY count DESC, tag) FROM labels),'[]') AS top_tags
    FROM active`);
  return summary;
}

// Keep meaningful parameters, their order and fragments, as in Library health.
// A scheme upgrade or trailing slash is only evidence for manual review.
function comparisonKey(raw: string) {
  const url = URL.parse(duplicateKey(raw));
  if (
    !url ||
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    return;
  if (!url.port) url.protocol = "https:";
  if (url.pathname.endsWith("/") && url.pathname.length > 1) {
    url.pathname = url.pathname.slice(0, -1);
  }
  return bookmarkDigest(url.href).toString("hex");
}

interface Link {
  id: string;
  url: string;
  captured: string | null;
  canonical: string | null;
}

export function reviewDuplicateLinks(page: number, importsOnly: boolean) {
  return withLibraryRead(async () => {
    // Fetch in batches so long original URLs and publisher metadata are never
    // held for the entire library. Only fingerprints and IDs survive a batch.
    await libraryQuery(
      `DECLARE duplicate_links NO SCROLL CURSOR FOR
      SELECT b.id,b.url,coalesce(v.metadata->>'capturedUrl',b.link_metadata->>'capturedUrl') AS captured,
        coalesce(v.metadata->>'canonicalUrl',b.link_metadata->>'canonicalUrl') AS canonical
      FROM bookmarks b LEFT JOIN bookmark_versions v ON v.bookmark_id=b.id AND v.version=b.latest_version
      WHERE b.trashed_at IS NULL AND (NOT $1::boolean OR b.added_via='import')
      ORDER BY b.saved_at,b.id DESC`,
      [importsOnly],
    );
    const seen = new Map<string, { id: string; source: string }>();
    const pairs: { first: string; second: string; evidence: string[] }[] = [];
    const limit = 25;
    let skip = (page - 1) * limit;
    scan: for (;;) {
      const { rows } = await libraryQuery<Link>(
        "FETCH FORWARD 500 FROM duplicate_links",
      );
      for (const row of rows) {
        const matched = new Set<string>();
        for (const source of ["url", "captured", "canonical"] as const) {
          const raw = row[source];
          if (!raw) continue;
          const key = comparisonKey(raw);
          if (!key) continue;
          const prior = seen.get(key);
          if (!prior) {
            seen.set(key, { id: row.id, source });
            continue;
          }
          if (prior.id === row.id || matched.has(prior.id)) continue;
          matched.add(prior.id);
          if (skip > 0) {
            skip--;
            continue;
          }
          pairs.push({
            first: prior.id,
            second: row.id,
            evidence: [prior.source, source],
          });
          if (pairs.length > limit) break scan;
        }
      }
      if (rows.length < 500) break;
    }
    await libraryQuery("CLOSE duplicate_links");
    const hasNext = pairs.length > limit;
    const items = pairs.slice(0, limit);
    const ids = [
      ...new Set(items.flatMap((pair) => [pair.first, pair.second])),
    ];
    const { rows: bookmarks } = await libraryQuery(
      `SELECT id,domain,
      left(nullif(coalesce(title_override,title),url),180) AS title,saved_at,read_at,starred,
      latest_version IS NOT NULL AS has_copy,notes<>'' AS has_notes,
      EXISTS(SELECT FROM bookmark_highlights h WHERE h.bookmark_id=b.id) AS has_highlights
      FROM bookmarks b WHERE id=ANY($1::uuid[]) ORDER BY saved_at,id DESC`,
      [ids],
    );
    return { pairs: items, bookmarks, hasNext };
  });
}
