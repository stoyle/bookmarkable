import { saveTranscript } from "#lib/server/youtube-transcript.ts";
import { diffWordsWithSpace } from "diff";
import {
  layoutForReaderMode,
  readerProgressCookie,
} from "#lib/reader-style.ts";
import { originalDirectParam, readerAssets } from "#lib/reader-assets.ts";
import { versionNumber } from "#lib/article-version.ts";
import { youtubeVideoId } from "#lib/youtube.ts";
import { error, fail, redirect } from "@sveltejs/kit";
import { starBookmark } from "#lib/server/bookmark-star.ts";
import { publisherCaptureNotice } from "#lib/publisher-capture-notice.ts";
import { issueExplanation } from "#lib/library-health.ts";
import { latestCaptureFailureCode } from "#lib/server/library-health.ts";
import {
  bookmarkId,
  detailsInput,
  lifecycleAction,
} from "#lib/bookmark-input.ts";
import {
  libraryUrl,
  readerReturn,
  readerUrl,
  readLibraryFilters,
} from "#lib/library-url.ts";
import {
  bookmarkNeighbors,
  changeBookmarkLifecycle,
  deleteOlderVersion,
  deletePrivateCopy,
  findBookmark,
  findOriginalSnapshot,
  findVersion,
  listTags,
  listVersions,
  liveBookmarkIds,
  queueCapture,
  savedFeedItem,
  setRead,
  unreadCount,
  updateDetails,
} from "#lib/server/bookmarks.ts";
import { listCollections } from "#lib/server/collections.ts";
import { listHighlights } from "#lib/server/highlights.ts";
import {
  estimatedReadingMinutes,
  liveProgressVersion,
  readingWordCount,
} from "#lib/reading-progress.ts";
import { readingPositions } from "#lib/server/reading-progress.ts";
import { captureNext } from "#lib/server/capture.ts";
import { withLibraryRead } from "#lib/server/library-db.ts";
import { renderSavedReader } from "#lib/server/reader-document.ts";
import {
  allowOriginalAssets,
  preferredReaderAssets,
  preferredTrackerFiltering,
  restoreOriginalProxy,
  saveReaderPreferences,
  temporaryOriginalToken,
} from "#lib/server/reader-assets.ts";
import type { Actions, PageServerLoad } from "./$types";

function validId(value: string) {
  const id = bookmarkId.safeParse(value);
  if (!id.success) error(404, "Bookmark not found");
  return id.data;
}

export const load: PageServerLoad = async ({
  params,
  url,
  depends,
  cookies,
  locals,
}) => {
  depends("app:reader");
  const id = validId(params.id);
  const privateView =
    url.searchParams.get("assets") === "private" ||
    (url.searchParams.get("resume") === "1" &&
      url.searchParams.get("style") === "reader");
  const preferredMode = preferredReaderAssets(cookies);
  const assetMode = privateView ? "private" : preferredMode;
  const trackerFiltering = preferredTrackerFiltering(cookies);
  const privateReader = assetMode === "private";
  const style = layoutForReaderMode(assetMode);
  const back = readerReturn(url.searchParams.get("from"));
  const filters = readLibraryFilters(new URL(back, url));
  const requested = url.searchParams.get("version") || null;
  const compared = versionNumber(url.searchParams.get("compare"));
  const {
    bookmark,
    feedItem,
    hasFeedItem,
    feedFailure,
    selected,
    article,
    previous,
    versions,
    positions,
    trackPosition,
    suggestedTags,
    collections,
    highlights,
    unread,
    neighbors,
    liveNeighbors,
    captureFailureCode,
  } = await withLibraryRead(async () => {
    const bookmark = await findBookmark(id);
    if (!bookmark) error(404, "Bookmark not found");
    const snapshot =
      bookmark.added_via === "feed" && requested === null
        ? await savedFeedItem(id)
        : undefined;
    const source = url.searchParams.get("source");
    const feedFailure = !bookmark.latest_version ? snapshot?.failure : null;
    const preferFeed =
      !bookmark.latest_version &&
      (bookmark.trashed_at ||
        publisherCaptureNotice(feedFailure) ||
        feedFailure === "publisher_no_transform");
    const feedItem =
      snapshot && (source === "feed" || (source !== "article" && preferFeed))
        ? snapshot.item
        : null;
    const selected =
      requested !== null
        ? versionNumber(requested)
        : feedItem
          ? null
          : bookmark.latest_version;
    if (
      requested !== null &&
      (!selected || selected > (bookmark.latest_version ?? 0))
    ) {
      error(404, "Version not found");
    }
    const article = selected
      ? await findVersion(
          id,
          selected,
          style === "original" ? "unless-original" : "reader",
        )
      : null;
    if (selected && !article) error(404, "Version not found");
    const previous =
      selected && compared && compared < selected
        ? await findVersion(id, compared, "omit")
        : null;
    const trackPosition =
      !feedItem &&
      filters.view === "queue" &&
      !bookmark.read_at &&
      !bookmark.trashed_at &&
      !previous;
    const neighbors = back.startsWith("/feeds")
      ? { previous: null, next: null }
      : await bookmarkNeighbors(filters, id);
    return {
      bookmark,
      feedItem,
      hasFeedItem: Boolean(snapshot),
      feedFailure,
      trackPosition,
      captureFailureCode:
        bookmark.capture_state === "unavailable"
          ? await latestCaptureFailureCode(id)
          : null,
      selected,
      article,
      previous,
      versions: bookmark.latest_version
        ? await listVersions(id, bookmark.latest_version)
        : [],
      positions: trackPosition
        ? await readingPositions(id, selected ?? liveProgressVersion)
        : [],
      suggestedTags: await listTags(),
      collections: await listCollections(),
      highlights: await listHighlights(id),
      unread: await unreadCount(),
      neighbors,
      liveNeighbors:
        neighbors.previous || neighbors.next
          ? await liveBookmarkIds([neighbors.previous, neighbors.next])
          : new Set<string>(),
    };
  });

  let comparison = null;
  if (previous && article) {
    const text = (version: typeof article) =>
      [version.title, version.byline, version.article_text]
        .filter(Boolean)
        .join("\n\n");
    const before = text(previous);
    const after = text(article);
    const matches = before === after;
    const changes = matches
      ? undefined
      : diffWordsWithSpace(before, after, {
          timeout: 100,
          maxEditLength: 4000,
        });
    comparison = {
      previous: previous.version,
      matches,
      changes:
        changes?.map((change, index) => {
          if (change.added || change.removed || change.value.length <= 320) {
            return change;
          }
          const start = index === 0 ? "" : change.value.slice(0, 140).trimEnd();
          const end =
            index === changes.length - 1
              ? ""
              : change.value.slice(-140).trimStart();
          return {
            ...change,
            value: [start, "…", end].filter(Boolean).join("\n\n"),
          };
        }) ?? null,
    };
  }

  const readerHtml = comparison ? null : (article?.article_html ?? null);
  const reader = readerHtml
    ? renderSavedReader(readerHtml, {
        account: locals.account?.id,
        id,
        version: selected,
        source: bookmark.url,
        mode: "private",
        filterTrackers: trackerFiltering,
      })
    : null;
  const youtubeVideo = youtubeVideoId(bookmark.url);
  const liveArticle =
    !feedItem && !bookmark.trashed_at && selected === null && !youtubeVideo;
  const liveOriginal = liveArticle && style === "original";
  return {
    bookmark,
    feedItem,
    hasFeedItem,
    feedFailure,
    fallbackToFeed:
      hasFeedItem &&
      liveArticle &&
      url.searchParams.get("source") !== "article",
    youtubeVideo,
    copyFailure:
      bookmark.capture_state === "unavailable"
        ? issueExplanation(captureFailureCode ?? null)
        : null,
    liveArticle,
    liveOriginal,
    article: article
      ? {
          title: article.title,
          byline: article.byline,
          captured_at: article.captured_at,
          metadata: article.metadata,
          article_html: reader?.html ?? readerHtml,
          has_reader: article.has_reader,
          has_original: !privateReader && article.has_original,
        }
      : {
          title: bookmark.title,
          byline: bookmark.byline,
          article_html: null,
          has_reader: false,
          has_original: false,
          captured_at: null,
          metadata: null,
        },
    versions,
    selected,
    historical: requested !== null && selected !== bookmark.latest_version,
    comparison,
    suggestedTags,
    collections,
    highlights,
    passageId:
      bookmarkId.safeParse(url.searchParams.get("passage")).data ?? null,
    showPassages: url.searchParams.get("passages") === "1",
    style,
    privateView,
    privateReader,
    privateNeighborLayout: preferredMode === "private",
    assetMode,
    trackerFiltering,
    blockedAssets: reader?.blocked ?? [],
    originalDirect: temporaryOriginalToken(
      cookies,
      url.searchParams.get(originalDirectParam),
    ),
    unread,
    back,
    previousArticle: neighbors.previous
      ? readerUrl(neighbors.previous, back)
      : null,
    nextArticle: neighbors.next ? readerUrl(neighbors.next, back) : null,
    previousLive:
      neighbors.previous && liveNeighbors.has(neighbors.previous)
        ? `/read/${neighbors.previous}/live`
        : null,
    nextLive:
      neighbors.next && liveNeighbors.has(neighbors.next)
        ? `/read/${neighbors.next}/live`
        : null,
    trackPosition,
    resumePosition: comparison
      ? null
      : (positions.find(
          ({ layout }) =>
            layout ===
            (style === "original" && (article?.has_original || liveOriginal)
              ? "original"
              : "reader"),
        ) ?? null),
    showProgress: cookies.get(readerProgressCookie) !== "off",
    wordCount: readingWordCount(article?.article_text),
    estimatedMinutes: comparison
      ? null
      : estimatedReadingMinutes(article?.article_text),
  };
};

export const actions: Actions = {
  star: starBookmark,
  transcript: async ({ params, request }) => {
    const id = validId(params.id);
    const form = await request.formData();
    const result = await saveTranscript(id, form.get("transcript"));
    if (result === "invalid")
      return fail(400, {
        error: "Enter up to 100,000 characters of plain text.",
      });
    if (result === "limit")
      return fail(409, { error: "Private copy storage is full." });
    if (result !== "saved")
      return fail(409, {
        error: "This bookmark can no longer accept a transcript.",
      });
    return { message: "Transcript saved." };
  },
  originalAssets: async ({ cookies, params, request, url }) => {
    const id = validId(params.id);
    const command = (await request.formData()).get("mode");
    const query = new URLSearchParams({
      from: readerReturn(url.searchParams.get("from")),
    });
    const version = versionNumber(url.searchParams.get("version"));
    if (version) query.set("version", String(version));
    if (command === "direct") {
      if (preferredReaderAssets(cookies) !== "proxied") {
        return fail(409, { error: "This view is no longer using the proxy." });
      }
      if (!(await findOriginalSnapshot(id, version))) {
        error(404, "Original layout unavailable");
      }
      query.set(originalDirectParam, allowOriginalAssets(cookies, id));
    } else if (command === "proxied") {
      restoreOriginalProxy(cookies, id);
    } else {
      return fail(400, { error: "Choose how to load publisher assets." });
    }
    redirect(303, `?${query}`);
  },

  readerAssets: async ({ cookies, request, url }) => {
    const fields = await request.formData();
    if (!saveReaderPreferences(cookies, fields)) {
      return fail(400, { error: "Choose a reader privacy setting." });
    }
    const params = new URLSearchParams(url.searchParams);
    params.delete("/readerAssets");
    if (readerAssets(fields.get("mode"))) {
      params.delete("assets");
      params.delete("style");
      params.delete(originalDirectParam);
    }
    redirect(303, `${url.pathname}?${params}`);
  },

  lifecycle: async ({ params, request, url }) => {
    const form = await request.formData();
    const action = lifecycleAction.safeParse(form.get("action"));
    if (!action.success) {
      return fail(400, { error: "Choose a valid bookmark action." });
    }
    if (!(await changeBookmarkLifecycle(validId(params.id), action.data))) {
      return fail(409, { error: "This bookmark has already changed." });
    }
    if (action.data === "trash") {
      redirect(303, readerReturn(url.searchParams.get("from")));
    }
    return { message: "Restored." };
  },

  capture: async ({ params }) => {
    const id = validId(params.id);
    if (!(await queueCapture(id))) {
      const bookmark = await findBookmark(id);
      if (
        bookmark &&
        !bookmark.trashed_at &&
        (bookmark.capture_state === "pending" ||
          bookmark.capture_state === "fetching")
      )
        return {};
      return fail(409, {
        copyError: "The private copy request is no longer available.",
      });
    }
    void captureNext();
    return {};
  },

  deleteCopy: async ({ params, request, url }) => {
    const id = validId(params.id);
    const form = await request.formData();
    const version = versionNumber(String(form.get("version")));
    const highlights = Number(form.get("highlights"));
    const notes = Number(form.get("notes"));
    if (
      form.get("confirm") !== "yes" ||
      !version ||
      !Number.isSafeInteger(highlights) ||
      highlights < 0 ||
      !Number.isSafeInteger(notes) ||
      notes < 0 ||
      notes > highlights
    ) {
      return fail(400, { copyError: "Confirm removal of the private copy." });
    }
    if (!(await deletePrivateCopy(id, { version, highlights, notes }))) {
      return fail(409, {
        copyError:
          "The private copy or its passages changed. Review them and try again.",
      });
    }
    redirect(303, readerUrl(id, readerReturn(url.searchParams.get("from"))));
  },

  deleteVersion: async ({ params, request, url }) => {
    const form = await request.formData();
    const input = form.get("version");
    const version = typeof input === "string" ? versionNumber(input) : null;
    if (!version || form.get("confirm") !== "yes") {
      return fail(400, { error: "Confirm which older version to delete." });
    }
    const id = validId(params.id);
    if (!(await deleteOlderVersion(id, version))) {
      return fail(409, { error: "This older version is no longer available." });
    }
    redirect(303, readerUrl(id, readerReturn(url.searchParams.get("from"))));
  },

  state: async ({ params, request, url }) => {
    const form = await request.formData();
    const state = form.get("state");
    if (state !== "read" && state !== "unread" && state !== "next") {
      return fail(400, { error: "Invalid reading state." });
    }
    const id = validId(params.id);
    const back = readerReturn(url.searchParams.get("from"));
    const filters = readLibraryFilters(new URL(back, url));
    const queue =
      state === "next" && filters.view === "queue"
        ? await bookmarkNeighbors(filters, id)
        : null;
    if (!(await setRead(id, state !== "unread"))) {
      error(404, "Bookmark not found");
    }
    if (queue) {
      redirect(
        303,
        queue.next
          ? readerUrl(queue.next, back)
          : libraryUrl({ ...filters, page: 1 }),
      );
    }
    return {
      message: state === "unread" ? "Added to Read later." : "Marked read.",
    };
  },

  details: async ({ params, request }) => {
    const form = await request.formData();
    const title = form.get("title") ?? undefined;
    const tags = String(form.get("tags") || "");
    const notes = String(form.get("notes") || "");
    const collection = form.get("collection") ?? undefined;
    const details = detailsInput.safeParse({ title, tags, notes, collection });
    const draft = {
      tags,
      notes,
      title: typeof title === "string" ? title : "",
    };
    if (!details.success) {
      return fail(400, {
        ...draft,
        collection: typeof collection === "string" ? collection : undefined,
        error: details.error.issues[0].message,
      });
    }
    if (!(await updateDetails(validId(params.id), details.data))) {
      return fail(409, {
        ...draft,
        error:
          "This bookmark or collection is no longer available. Check the collection and try again.",
      });
    }
    return { message: "Bookmark updated." };
  },
};
