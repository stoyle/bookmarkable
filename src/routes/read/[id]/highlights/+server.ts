import {
  bookmarkId,
  passageNoteInput,
  readerHighlightInput,
} from "#lib/bookmark-input.ts";
import {
  removeHighlight,
  saveHighlight,
  setHighlightNote,
} from "#lib/server/highlights.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async ({ params, request, url }) => {
  if (request.headers.get("origin") !== url.origin) {
    return new Response(null, { status: 403 });
  }
  const id = bookmarkId.safeParse(params.id);
  if (!id.success) return new Response(null, { status: 404 });

  const body = await request.text();
  const input = readerHighlightInput.safeParse(parseInput(body));
  if (!input.success) {
    return Response.json({ error: input.error.issues[0].message }, {
      status: 400,
    });
  }
  if (!await saveHighlight(id.data, input.data.quote, input.data)) {
    return Response.json({
      error: "The passage could not be saved for this version.",
    }, { status: 409 });
  }
  return new Response(null, { status: 204 });
};

export const DELETE: RequestHandler = async ({ params, request, url }) => {
  if (request.headers.get("origin") !== url.origin) {
    return new Response(null, { status: 403 });
  }
  const id = bookmarkId.safeParse(params.id);
  const highlight = bookmarkId.safeParse(url.searchParams.get("id"));
  if (
    !id.success || !highlight.success ||
    !await removeHighlight(id.data, highlight.data)
  ) {
    return new Response(null, { status: 404 });
  }
  return new Response(null, { status: 204 });
};

export const PATCH: RequestHandler = async ({ params, request, url }) => {
  if (request.headers.get("origin") !== url.origin) {
    return new Response(null, { status: 403 });
  }
  const id = bookmarkId.safeParse(params.id);
  const highlight = bookmarkId.safeParse(url.searchParams.get("id"));
  if (!id.success || !highlight.success) {
    return new Response(null, { status: 404 });
  }
  const input = passageNoteInput.safeParse(parseInput(await request.text()));
  if (!input.success) {
    return Response.json({ error: input.error.issues[0].message }, {
      status: 400,
    });
  }
  if (!await setHighlightNote(id.data, highlight.data, input.data.note)) {
    return Response.json({ error: "Passage unavailable." }, { status: 404 });
  }
  return new Response(null, { status: 204 });
};

function parseInput(text: string): unknown {
  if (text.length > 13_000) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
