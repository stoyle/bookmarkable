import {
  bookmarkId,
  liveHighlightInput,
  passageNoteInput,
  readerHighlightInput,
} from "#lib/bookmark-input.ts";
import {
  removeHighlight,
  saveHighlight,
  setHighlightNote,
} from "#lib/server/highlights.ts";
import { JSDOM } from "jsdom";
import { findBookmark } from "#lib/server/bookmarks.ts";
import { readLiveArticle } from "#lib/server/live-article.ts";
import { preferredReaderAssets } from "#lib/server/reader-assets.ts";
import { requestSlots } from "#lib/server/request-slots.ts";
import type { RequestHandler } from "./$types";

const liveSlot = requestSlots(4);

export const POST: RequestHandler = async ({
  params,
  request,
  url,
  cookies,
  locals,
}) => {
  if (request.headers.get("origin") !== url.origin) {
    return new Response(null, { status: 403 });
  }
  const id = bookmarkId.safeParse(params.id);
  if (!id.success) return new Response(null, { status: 404 });

  const body = parseInput(await request.text());
  if (body && typeof body === "object" && "revision" in body) {
    const input = liveHighlightInput.safeParse(body);
    if (!input.success) {
      return Response.json(
        { error: input.error.issues[0].message },
        {
          status: 400,
        },
      );
    }
    const account = locals.account;
    if (!account || preferredReaderAssets(cookies) !== "private") {
      return Response.json(
        {
          error: "Switch to Private mode to highlight a live article.",
        },
        { status: 403 },
      );
    }
    const bookmark = await findBookmark(id.data);
    if (!bookmark || bookmark.trashed_at || bookmark.latest_version !== null) {
      return new Response(null, { status: 404 });
    }
    const release = liveSlot(account.id);
    if (!release) {
      return Response.json(
        {
          error: "The live reader is busy. Try again shortly.",
        },
        { status: 429 },
      );
    }
    const { quote, start, end, revision } = input.data;
    try {
      const article = await readLiveArticle(bookmark.url, request.signal).catch(
        () => null,
      );
      if (
        article?.revision !== revision ||
        JSDOM.fragment(article.html).textContent?.slice(start, end) !== quote
      ) {
        return Response.json(
          {
            error:
              "This passage could not be verified. Reload the live article and try again.",
          },
          { status: 409 },
        );
      }
      if (await saveHighlight(id.data, quote, input.data)) {
        return new Response(null, { status: 204 });
      }
      return Response.json(
        {
          error: "The bookmark has changed. Reload it and try again.",
        },
        { status: 409 },
      );
    } finally {
      release();
    }
  }
  const input = readerHighlightInput.safeParse(body);
  if (!input.success) {
    return Response.json(
      { error: input.error.issues[0].message },
      {
        status: 400,
      },
    );
  }
  if (!(await saveHighlight(id.data, input.data.quote, input.data))) {
    return Response.json(
      {
        error: "The passage could not be saved for this version.",
      },
      { status: 409 },
    );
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
    !id.success ||
    !highlight.success ||
    !(await removeHighlight(id.data, highlight.data))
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
    return Response.json(
      { error: input.error.issues[0].message },
      {
        status: 400,
      },
    );
  }
  if (!(await setHighlightNote(id.data, highlight.data, input.data.note))) {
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
