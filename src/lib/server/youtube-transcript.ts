import { transcriptLimit, youtubeVideoId } from "../youtube.ts";
import { withLibraryWrite } from "./library-db.ts";

export function parseTranscript(input: unknown) {
  if (
    typeof input !== "string" ||
    input.length > transcriptLimit ||
    input.includes("\0")
  )
    return null;
  const text = input.replaceAll(/\r\n?/g, "\n").trim();
  if (!text) return null;
  const escaped = text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  const html = escaped
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replaceAll("\n", "<br>")}</p>`)
    .join("");
  return { text, html };
}

export async function saveTranscript(id: string, input: unknown) {
  const transcript = parseTranscript(input);
  if (!transcript) return "invalid";
  try {
    return await withLibraryWrite(async (client) => {
      const { rows } = await client.query<{ url: string }>(
        `
        SELECT url FROM bookmarks WHERE id = $1 AND trashed_at IS NULL
          AND latest_version IS NULL AND capture_state IN ('live', 'unavailable')
          AND NOT copy_blocked(url) FOR UPDATE`,
        [id],
      );
      if (!rows[0] || !youtubeVideoId(rows[0].url)) return "unavailable";
      await client.query(
        `
        WITH saved AS (
          INSERT INTO bookmark_versions
            (bookmark_id, version, captured_at, title, byline, article_html, article_text)
          SELECT id, coalesce(last_removed_version, 0) + 1, now(), title,
            coalesce(byline, link_metadata->>'byline'), $2, $3
          FROM bookmarks WHERE id = $1
          RETURNING version
        )
        UPDATE bookmarks SET latest_version = saved.version, capture_state = 'ready',
          article_text = $3 FROM saved WHERE id = $1`,
        [id, transcript.html, transcript.text],
      );
      return "saved";
    });
  } catch (e) {
    if (e instanceof Error && "code" in e && e.code === "P1002") return "limit";
    throw e;
  }
}
