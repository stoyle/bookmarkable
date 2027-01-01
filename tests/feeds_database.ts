import assert from "node:assert/strict";
import { isActionFailure } from "@sveltejs/kit";
import { saveCollection } from "../src/lib/server/collections.ts";
import { accountUsage } from "../src/lib/server/account-usage.ts";
import { Buffer } from "node:buffer";
import {
  findBookmark,
  saveBookmark,
  savedFeedItem,
} from "../src/lib/server/bookmarks.ts";
import { database } from "../src/lib/server/db.ts";
import { parseFeedHideDraft } from "../src/lib/feed-hide-rules.ts";
import {
  keepFeedItemVisible,
  listFeedHideRules,
  previewFeedHideRule,
  removeFeedHideRule,
  saveFeedHideRule,
  setFeedHideRuleEnabled,
} from "../src/lib/server/feed-hide-rules.ts";
import {
  createFeedFolder,
  listFeedFolders,
  moveFeedSubscriptions,
  removeFeedFolder,
  renameFeedFolder,
} from "../src/lib/server/feed-folders.ts";
import { exportFeedOpml } from "../src/lib/server/feed-opml-export.ts";
import { feedDay } from "../src/lib/server/feed-day.ts";
import {
  feedInbox,
  feedReadingBatch,
  feedReadingItem,
  feedUnreadBadge,
  feedUnreadCount,
  findFeedIconUrl,
  findFeedReadingText,
  findFeedThumbnailUrl,
  markAllFeedItemsRead,
  markFeedItem,
  markFeedItems,
  refreshDueFeeds,
  refreshOverdueFeeds,
  subscribeToFeed,
  subscribeToFeeds,
  unsubscribeFromFeed,
} from "../src/lib/server/feeds.ts";
import { ownerId, withLibrary } from "../src/lib/server/library-db.ts";
import { POST as openFeedDocument } from "../src/routes/feeds/read/[id]/document/+server.ts";

import { actions as manageFeeds } from "../src/routes/(library)/feeds/manage/+page.server.ts";
import { actions as feedActions } from "../src/routes/(library)/feeds/+page.server.ts";
import { actions as importActions } from "../src/routes/(library)/import/+page.server.ts";

import { actions as hideRuleActions } from "../src/routes/(library)/feeds/rules/+page.server.ts";

function markFeedSelectionRead(filters: Record<string, string>) {
  const query = new URLSearchParams(filters);
  const url = new URL(`http://localhost/feeds?/markAll&${query}`);
  return feedActions.markAll({ url } as Parameters<
    typeof feedActions.markAll
  >[0]);
}

function removeFeed(id: string) {
  return manageFeeds.unsubscribe({
    request: new Request("http://localhost/feeds/manage?/unsubscribe", {
      method: "POST",
      body: new URLSearchParams({ feed: id }),
    }),
  } as Parameters<typeof manageFeeds.unsubscribe>[0]);
}

const subscriber = "45c1ed09-030a-44cb-9197-56d6f4f5046b";
const feedUrl = "https://feeds.example.org/feed.xml";
const article = "https://feeds.example.org/story";
const secondArticle = "https://feeds.example.org/another";
let requests = 0;
const signal = new AbortController().signal;
const refresh = (feed?: string) =>
  refreshDueFeeds(
    signal,
    (url, validators) => {
      requests++;
      assert.equal(url, feedUrl);
      if (requests === 2) assert.equal(validators?.etag, '"feed-one"');
      if (feed) assert.equal(validators, undefined);
      return Promise.resolve({
        source: Buffer.from(
          `<rss xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/"
            xmlns:slash="http://purl.org/rss/1.0/modules/slash/"><channel><title>Example</title>
      <link>/home</link><description>Publisher description</description><image><url>/icon-${requests}.png</url></image>
      <item><guid>stable-one</guid><title>Story ${requests}</title><link>${article}</link>
      <slash:comments>${requests}</slash:comments><comments>/discussion-${requests}</comments>
      <dc:creator>Editor ${requests}</dc:creator><category>Feature</category><category>News</category>
      <description>Short description</description>
      <enclosure type="image/jpeg" url="/photo-${requests}.jpg"/><content:encoded><![CDATA[<p>Full feed entry ${requests}.</p>]]></content:encoded></item>
      <item><guid>stable-two</guid><title>Another story</title><link>${secondArticle}</link><category>Brief</category><category>News</category></item>
    </channel></rss>`,
        ),
        url,
        contentType: "application/rss+xml",
        encoding: "identity",
        transferredBytes: 0,
        notModified: false,
        headers: { etag: '"feed-one"' },
      });
    },
    { feed },
  );

try {
  await database().query(
    "INSERT INTO app_users (id, name, role) VALUES ($1, 'Feed subscriber', 'member')",
    [subscriber],
  );
  const feed = await withLibrary(subscriber, async () => {
    const id = await subscribeToFeed(feedUrl);
    assert.ok(id);
    assert.equal(await subscribeToFeed(feedUrl), undefined);
    assert.equal((await feedInbox(id, "all", 1)).items.length, 0);
    assert.equal(requests, 0);
    assert.equal((await refresh()).checked, 1);
    const inbox = await feedInbox(id, "unread", 1);
    assert.deepEqual(inbox.topics, [
      { topic: "Brief", count: 1 },
      { topic: "Feature", count: 1 },
      { topic: "News", count: 2 },
    ]);
    assert.equal(inbox.subscriptions[0].description, "Publisher description");
    assert.equal(
      inbox.subscriptions[0].website_url,
      "https://feeds.example.org/home",
    );
    assert.ok(inbox.subscriptions[0].icon_key);
    assert.equal(
      await findFeedIconUrl(id),
      "https://feeds.example.org/icon-1.png",
    );
    assert.equal(inbox.subscriptions[0].unread, 2);
    assert.equal(inbox.subscriptions[0].matchingCount, 2);
    assert.equal(inbox.matchingCount, 2);
    assert.equal(inbox.allFeedsCount, 2);
    assert.deepEqual(inbox.folderCounts, { unfiled: 2 });
    assert.equal((await feedInbox(id, "read", 1)).matchingCount, 0);
    assert.equal(await feedUnreadCount(), 2);
    const [newer, older] = inbox.items;
    assert.equal(older.has_publication_date, false);
    assert.equal((await feedReadingItem(newer.id, id))?.next_id, older.id);
    assert.equal((await feedReadingItem(older.id, id))?.previous_id, newer.id);
    const listedAt = new Date(Date.now() + 1000);
    const scope = {
      feed: id,
      folder: null,
      topic: null,
      listedAt,
      status: "unread",
    } as const;
    const reading = await feedReadingBatch(scope, 0, true);
    assert.deepEqual(
      reading.items.map(({ id }) => id),
      [newer.id, older.id],
    );
    assert.equal(reading.next, null);
    const story = reading.items.find((item) => item.url === article);
    assert.match(story?.thumbnail ?? "", /^\/feeds\/thumbnail\//);
    assert.equal(story?.text, "Full feed entry 1.");
    assert.equal(story?.hasPublicationDate, false);
    assert.equal(await findFeedReadingText(story!.id), "Full feed entry 1.");
    const longText = "a".repeat(2200) + " more";
    await database().query(
      "UPDATE feed_items SET reader_text = $2 WHERE id = $1",
      [story!.id, longText],
    );
    const preview = (await feedReadingBatch(scope, 0, false)).items.find(
      (item) => item.id === story!.id,
    );
    assert.equal(preview?.text, longText.slice(0, 2200));
    assert.equal(preview?.clipped, true);
    assert.equal(await findFeedReadingText(story!.id), longText);
    await database().query(
      "UPDATE feed_items SET reader_text = $2 WHERE id = $1",
      [story!.id, story!.text],
    );
    assert.equal(reading.total, 2);
    assert.equal(reading.alreadyRead, 0);
    assert.deepEqual(
      await withLibrary(ownerId, () =>
        markFeedItems([newer.id, older.id], true),
      ),
      [],
    );
    const initialPosition = await feedReadingItem(
      newer.id,
      id,
      undefined,
      null,
      "unread",
      null,
      listedAt,
    );
    assert.equal(initialPosition?.list_position, 1);
    assert.equal(initialPosition?.list_total, 2);
    assert.equal(initialPosition?.next_id, older.id);
    await database().query("UPDATE feed_items SET read_at = $2 WHERE id = $1", [
      newer.id,
      new Date(listedAt.getTime() + 1000),
    ]);
    const nextPosition = await feedReadingItem(
      older.id,
      id,
      undefined,
      null,
      "unread",
      null,
      listedAt,
    );
    assert.equal(nextPosition?.list_position, 2);
    assert.equal(nextPosition?.list_total, 2);
    assert.equal(nextPosition?.previous_id, newer.id);
    const resumed = await feedReadingBatch(scope, 0, false);
    assert.equal(resumed.alreadyRead, 1);
    assert.deepEqual(
      resumed.items.map(({ id, read, thumbnail }) => [id, read, thumbnail]),
      [
        [newer.id, true, null],
        [older.id, false, null],
      ],
    );
    assert.deepEqual(
      (await markFeedItems([older.id], true)).map(({ id }) => id),
      [older.id],
    );
    assert.equal((await feedReadingBatch(scope, 0, false)).alreadyRead, 2);
    await markFeedItems([older.id], false);
    assert.equal((await feedReadingBatch(scope, 0, false)).alreadyRead, 1);
    const openedAfterRead = new Date(listedAt.getTime() + 2000);
    const readBatch = await feedReadingBatch(
      { ...scope, listedAt: openedAfterRead, status: "read" },
      0,
      false,
    );
    assert.deepEqual(
      readBatch.items.map(({ id }) => id),
      [newer.id],
    );
    assert.equal(readBatch.alreadyRead, 1);
    const allBatch = await feedReadingBatch(
      { ...scope, listedAt: openedAfterRead, status: "all" },
      0,
      false,
    );
    assert.deepEqual(
      allBatch.items.map(({ id }) => id),
      [newer.id, older.id],
    );
    assert.equal(allBatch.alreadyRead, 1);
    const anchoredOlderItem = await feedReadingItem(
      older.id,
      id,
      undefined,
      null,
      "unread",
      null,
      openedAfterRead,
      newer.id,
    );
    assert.equal(anchoredOlderItem?.previous_id, newer.id);
    assert.equal(anchoredOlderItem?.list_total, 2);
    const withoutReadItem = await feedReadingItem(
      older.id,
      id,
      undefined,
      null,
      "unread",
      null,
      openedAfterRead,
    );
    assert.equal(withoutReadItem?.list_total, 1);
    await markFeedItem(newer.id, false);
    const afterMarkedUnread = await feedReadingItem(
      older.id,
      id,
      undefined,
      null,
      "unread",
      null,
      openedAfterRead,
    );
    assert.equal(afterMarkedUnread?.list_position, 1);
    assert.equal(afterMarkedUnread?.list_total, 1);
    assert.equal(afterMarkedUnread?.previous_id, null);
    await database().query(
      "UPDATE feed_items SET published_at = $2 WHERE id = $1",
      [older.id, new Date(listedAt.getTime() + 1000)],
    );
    const afterPublisherEdit = await feedReadingItem(
      older.id,
      id,
      undefined,
      null,
      "unread",
      null,
      listedAt,
    );
    assert.equal(afterPublisherEdit?.has_publication_date, true);
    assert.equal(
      afterPublisherEdit?.displayed_at.getTime(),
      listedAt.getTime() + 1000,
    );
    assert.equal(afterPublisherEdit?.list_position, 2);
    assert.equal(afterPublisherEdit?.previous_id, newer.id);
    await database().query(
      "UPDATE feed_items SET published_at = $2 WHERE id = $1",
      [older.id, older.displayed_at],
    );
    assert.equal((await feedReadingItem(newer.id, id))?.bookmark_id, null);
    const entry = inbox.items.find((item) => item.url === article)!;
    assert.equal(entry.byline, "Editor 1");
    assert.equal(entry.discussion_count, 1);
    assert.deepEqual(
      (await feedInbox(id, "unread", 1, undefined, null, "Feature")).items.map(
        ({ id }) => id,
      ),
      [entry.id],
    );
    const topicReading = await feedReadingItem(
      entry.id,
      id,
      undefined,
      null,
      "all",
      "Feature",
    );
    assert.equal(topicReading?.previous_id, null);
    assert.equal(topicReading?.next_id, null);
    assert.equal(topicReading?.byline, "Editor 1");
    assert.equal(topicReading?.discussion_count, 1);
    assert.equal(
      entry.discussion_url,
      "https://feeds.example.org/discussion-1",
    );
    assert.equal(
      (await feedReadingItem(entry.id, id))?.discussion_url,
      entry.discussion_url,
    );
    assert.equal(entry.summary, "Short description");
    assert.ok(entry.thumbnail_key);
    assert.equal(
      await findFeedThumbnailUrl(entry.id),
      "https://feeds.example.org/photo-1.jpg",
    );
    assert.equal(
      (await feedReadingItem(entry.id, id))?.reader_text,
      "Full feed entry 1.",
    );
    function openDocument(query: URLSearchParams) {
      const url = new URL(
        `https://bookmarkable.test/feeds/read/${entry.id}/document?${query}`,
      );
      const request = new Request(url, {
        method: "POST",
        headers: { origin: url.origin },
      });
      return openFeedDocument({
        url,
        request,
        params: { id: entry.id },
        locals: { account: { id: subscriber } },
      } as Parameters<typeof openFeedDocument>[0]);
    }
    assert.equal(
      (await openDocument(new URLSearchParams({ warm: older.id }))).status,
      204,
    );
    assert.equal(await feedUnreadCount(), 2);
    const feedDocument = await openDocument(
      new URLSearchParams({ layout: "feed" }),
    );
    assert.equal(feedDocument.status, 200);
    assert.deepEqual(await feedDocument.json(), { read: true });
    assert.equal((await feedInbox(id, "unread", 1)).items.length, 1);
    assert.equal((await refresh()).checked, 0);
    assert.ok(await createFeedFolder("Reading"));
    assert.equal(await createFeedFolder("reading"), false);
    const [folder] = await listFeedFolders();
    assert.equal(await moveFeedSubscriptions([id], folder.id), 1);
    const filed = await feedInbox(null, "all", 1, undefined, folder.id);
    assert.equal(filed.items.length, 2);
    assert.equal(filed.allFeedsCount, 2);
    assert.deepEqual(filed.folderCounts, { [folder.id]: 2 });
    assert.equal(
      (await feedInbox(null, "all", 1, undefined, "unfiled")).items.length,
      0,
    );
    return { id, entry: entry.id, folder: folder.id };
  });
  await withLibrary(ownerId, async () => {
    assert.equal((await feedInbox(null, "all", 1)).subscriptions.length, 0);
    assert.equal(await markFeedItem(feed.entry, false), undefined);
    assert.equal(await feedUnreadCount(), 0);
    assert.equal(await markAllFeedItemsRead(null), 0);
    assert.equal(await feedReadingItem(feed.entry, null), undefined);
    assert.equal(await findFeedThumbnailUrl(feed.entry), null);
    assert.equal(await findFeedReadingText(feed.entry), undefined);
    assert.equal(await findFeedIconUrl(feed.id), null);
    const removal = await removeFeed(feed.id);
    assert.ok(isActionFailure(removal));
    assert.equal(removal.status, 404);
    assert.equal(await unsubscribeFromFeed(feed.id), false);
    assert.deepEqual(await listFeedFolders(), []);
    assert.ok(!(await exportFeedOpml()).includes(feedUrl));
    assert.equal(await renameFeedFolder(feed.folder, "Foreign"), false);
    assert.equal(await removeFeedFolder(feed.folder), false);
    assert.equal(await moveFeedSubscriptions([feed.id], null), 0);
    const ownedFeed = await subscribeToFeed(
      "https://example.org/owner-test.xml",
    );
    assert.ok(ownedFeed);
    assert.equal(await moveFeedSubscriptions([ownedFeed], feed.folder), 0);
    assert.ok(await unsubscribeFromFeed(ownedFeed));
  });
  await database().query(
    "UPDATE feed_subscriptions SET next_refresh_at = now() WHERE id = $1",
    [feed.id],
  );
  await withLibrary(subscriber, async () => {
    assert.equal((await refresh()).checked, 1);
    const updated = (await feedInbox(feed.id, "all", 1)).items.find(
      (item) => item.id === feed.entry,
    )!;
    assert.equal(updated.title, "Story 2");
    assert.equal(updated.byline, "Editor 2");
    assert.equal(updated.discussion_count, 2);
    assert.equal(
      await findFeedIconUrl(feed.id),
      "https://feeds.example.org/icon-2.png",
    );
    assert.equal(
      updated.discussion_url,
      "https://feeds.example.org/discussion-2",
    );
    assert.equal(
      await findFeedThumbnailUrl(updated.id),
      "https://feeds.example.org/photo-2.jpg",
    );
    assert.ok(updated.read_at);
    await database().query(
      "UPDATE feed_subscriptions SET next_refresh_at = now() WHERE id = $1",
      [feed.id],
    );
    const unchanged = await refreshDueFeeds(signal, (url) =>
      Promise.resolve({
        url,
        source: Buffer.alloc(0),
        contentType: "application/rss+xml",
        encoding: "identity",
        transferredBytes: 0,
        notModified: true,
        headers: {},
      }),
    );
    assert.equal(unchanged.checked, 1);
    assert.equal(
      await findFeedIconUrl(feed.id),
      "https://feeds.example.org/icon-2.png",
    );
    await database().query(
      "UPDATE feed_items SET discussion_url = NULL WHERE id = $1",
      [updated.id],
    );
    await database().query(
      "UPDATE feed_subscriptions SET next_refresh_at = now() WHERE id = $1",
      [feed.id],
    );
    assert.equal((await refresh(feed.id)).failed, 0);
    assert.equal(
      (await feedReadingItem(updated.id, feed.id))?.discussion_url,
      "https://feeds.example.org/discussion-3",
    );
    const lastSuccess = (await feedInbox(feed.id, "all", 1)).subscriptions[0]
      .refreshed_at;
    assert.ok(lastSuccess);
    let retryValidators: unknown = null;
    const failDownload = (_url: string, validators?: unknown) => {
      retryValidators = validators;
      return Promise.reject(new Error("Offline fixture"));
    };
    assert.equal(
      (await refreshDueFeeds(signal, failDownload, { feed: feed.id })).checked,
      0,
    );
    await database().query(
      "UPDATE feed_subscriptions SET last_attempted_at = now() - interval '3 minutes' WHERE id = $1",
      [feed.id],
    );
    assert.equal((await refreshDueFeeds(signal, failDownload)).checked, 0);
    const controller = new AbortController();
    const canceled = await refreshDueFeeds(
      controller.signal,
      () => {
        controller.abort();
        return Promise.reject(controller.signal.reason);
      },
      { feed: feed.id },
    );
    assert.equal(canceled.checked, 0);
    const afterCancel = (await feedInbox(feed.id, "all", 1)).subscriptions[0];
    assert.equal(afterCancel.refresh_error, null);
    assert.deepEqual(afterCancel.last_checked_at, lastSuccess);

    const started = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    const retryPending = refreshDueFeeds(
      signal,
      async (url, validators) => {
        started.resolve();
        await finish.promise;
        return failDownload(url, validators);
      },
      { feed: feed.id },
    );
    await started.promise;
    try {
      const checking = (await feedInbox(feed.id, "all", 1)).subscriptions[0];
      assert.deepEqual(checking.last_checked_at, lastSuccess);
      assert.equal(checking.refresh_error, null);
    } finally {
      finish.resolve();
    }
    const retry = await retryPending;
    assert.equal(retry.checked, 1);
    assert.equal(retry.failed, 1);
    assert.equal(retryValidators, undefined);
    const failed = (await feedInbox(feed.id, "all", 1)).subscriptions[0];
    assert.ok(failed.refresh_error);
    assert.ok(failed.last_checked_at && failed.last_checked_at > lastSuccess);
    assert.deepEqual(failed.refreshed_at, lastSuccess);
    assert.equal(
      (await refreshDueFeeds(signal, failDownload, { feed: feed.id })).checked,
      0,
    );
    const day = feedDay("Europe/Oslo");
    await database().query(
      `UPDATE feed_items SET
         published_at = CASE WHEN id = $1 THEN $2::timestamptz ELSE NULL END,
         discovered_at = CASE WHEN id = $1 THEN $3::timestamptz ELSE $2::timestamptz END
       WHERE feed_id = $4`,
      [updated.id, day.start, day.end, feed.id],
    );
    let today = (await feedInbox(feed.id, "all", 1, day)).items;
    assert.equal(today.length, 2);
    assert.ok(today.some((item) => item.id === updated.id && item.read_at));
    const other = today.find((item) => item.id !== updated.id)!;
    await database().query(
      "UPDATE feed_items SET discovered_at = $2 WHERE id = $1",
      [other.id, day.end],
    );
    const todayView = await feedInbox(feed.id, "all", 1, day);
    today = todayView.items;
    assert.equal(
      todayView.subscriptions.find(({ id }) => id === feed.id)?.matchingCount,
      1,
    );
    assert.deepEqual(
      today.map(({ id }) => id),
      [updated.id],
    );
    assert.deepEqual((await feedInbox(feed.id, "all", 1, day)).topics, [
      { topic: "Feature", count: 1 },
      { topic: "News", count: 1 },
    ]);
    assert.deepEqual((await feedInbox(feed.id, "unread", 1, day)).topics, []);
    const emptyTopic = await feedInbox(
      feed.id,
      "unread",
      1,
      day,
      feed.folder,
      "Feature",
    );
    assert.deepEqual(emptyTopic.topics, [{ topic: "Feature", count: 0 }]);
    assert.deepEqual(emptyTopic.items, []);
    assert.equal(emptyTopic.matchingCount, 0);
    assert.equal(
      emptyTopic.subscriptions.find(({ id }) => id === feed.id)?.matchingCount,
      0,
    );
    const earlier = { ...day, start: null, end: day.start };
    await database().query(
      "UPDATE feed_items SET discovered_at = $2 WHERE id = $1",
      [other.id, new Date(day.start.getTime() - 1)],
    );
    assert.deepEqual(
      (await feedInbox(feed.id, "unread", 1, earlier, feed.folder, "Brief"))
        .topics,
      [
        { topic: "Brief", count: 1 },
        { topic: "News", count: 1 },
      ],
    );
    assert.deepEqual(
      (await feedInbox(feed.id, "unread", 1, earlier)).items.map(
        ({ id }) => id,
      ),
      [other.id],
    );
    assert.deepEqual(
      (await feedInbox(feed.id, "read", 1, day)).items.map(({ id }) => id),
      [updated.id],
    );
    assert.equal(
      (await feedReadingItem(updated.id, feed.id, undefined, null, "read"))
        ?.next_id,
      null,
    );
    assert.equal(
      (await feedReadingItem(updated.id, feed.id, undefined, null, "all"))
        ?.next_id,
      other.id,
    );
    for (const [status, count] of [
      ["unread", 1],
      ["read", 1],
      ["all", 2],
    ] as const) {
      const view = await feedInbox(feed.id, status, 1, undefined, feed.folder);
      assert.equal(view.matchingCount, count);
      assert.equal(
        view.subscriptions.find(({ id }) => id === feed.id)?.matchingCount,
        count,
      );
    }
    const topicView = await feedInbox(
      feed.id,
      "all",
      1,
      undefined,
      null,
      "Feature",
    );
    assert.equal(topicView.matchingCount, 1);
    assert.equal(topicView.allFeedsCount, 2);
    assert.deepEqual(topicView.folderCounts, { [feed.folder]: 2 });
    assert.equal(
      (await feedInbox(feed.id, "read", 1, day, feed.folder, "Feature"))
        .matchingCount,
      1,
    );
    await markFeedItem(updated.id, false);
    const laterPage = await feedInbox(
      feed.id,
      "all",
      2,
      earlier,
      feed.folder,
      "News",
    );
    assert.deepEqual(laterPage.items, []);
    assert.equal(laterPage.matchingCount, 1);
    assert.equal(laterPage.matchingUnread, 1);
    const readView = await feedInbox(
      feed.id,
      "read",
      1,
      earlier,
      feed.folder,
      "News",
    );
    assert.equal(readView.matchingCount, 0);
    assert.equal(readView.matchingUnread, 0);
    const bulkScope = {
      feed: feed.id,
      folder: feed.folder,
      date: "earlier",
      tz: day.zone,
    };
    assert.deepEqual(
      await markFeedSelectionRead({ ...bulkScope, topic: "Feature" }),
      {
        message: "No unread items in this view.",
      },
    );
    assert.deepEqual(
      await markFeedSelectionRead({ ...bulkScope, topic: "News" }),
      {
        message: "Marked 1 item as read.",
      },
    );
    assert.equal((await feedReadingItem(updated.id, feed.id))?.read_at, null);
    assert.ok((await feedReadingItem(other.id, feed.id))?.read_at);
    await markFeedItem(other.id, false);
    await database().query(
      "UPDATE feed_items SET discovered_at = $2 WHERE id = $1",
      [other.id, day.end],
    );
    assert.equal(
      (await feedReadingItem(updated.id, feed.id, day))?.previous_id,
      null,
    );
    assert.equal(
      (await feedReadingItem(updated.id, feed.id))?.previous_id,
      other.id,
    );
    await markFeedItem(updated.id, false);
    assert.deepEqual(
      await markFeedSelectionRead({
        ...bulkScope,
        date: "today",
        topic: "News",
      }),
      {
        message: "Marked 1 item as read.",
      },
    );
    assert.equal(await markAllFeedItemsRead(feed.id, day), 0);
    assert.equal(await feedUnreadCount(), 1);
    const all = { feed: null, folder: null };
    assert.deepEqual(await feedUnreadBadge(all), {
      count: 1,
      elsewhere: false,
    });
    assert.deepEqual(await feedUnreadBadge({ ...all, feed: feed.id, day }), {
      count: 1,
      elsewhere: true,
    });
    assert.deepEqual(await feedUnreadBadge({ ...all, folder: feed.folder }), {
      count: 1,
      elsewhere: false,
    });
    assert.deepEqual(await feedUnreadBadge({ ...all, folder: "unfiled" }), {
      count: 1,
      elsewhere: true,
    });
    assert.equal(await markAllFeedItemsRead(null), 1);
    assert.equal(await feedUnreadCount(), 0);
    assert.equal(await feedUnreadBadge(all), null);
    assert.equal(await feedUnreadBadge({ ...all, folder: feed.folder }), null);
    await markFeedItem(updated.id, false);
    assert.equal(await markAllFeedItemsRead(null, undefined, "unfiled"), 0);
    assert.equal(await markAllFeedItemsRead(null, undefined, feed.folder), 1);
    assert.equal(
      (await feedReadingItem(updated.id, null, undefined, "unfiled"))
        ?.previous_id,
      null,
    );
    assert.equal(
      (await feedReadingItem(updated.id, null, undefined, feed.folder))
        ?.previous_id,
      other.id,
    );
    assert.ok(await renameFeedFolder(feed.folder, "Read this"));
    assert.ok(await removeFeedFolder(feed.folder));
    assert.equal(
      (await feedInbox(null, "all", 1, undefined, "unfiled")).items.length,
      2,
    );
    const filed = await saveCollection({
      id: "",
      parent: "",
      name: "News",
      icon: "🗞️",
    });
    assert.ok(filed.id);
    const direct = await saveBookmark({
      url: article,
      readLater: false,
      collection: filed.id,
      tags: ["daily"],
    });
    const savedStory = (await feedInbox(feed.id, "all", 1)).items.find(
      (item) => item.bookmark_id === direct.id,
    );
    assert.deepEqual(savedStory?.collection, {
      id: filed.id,
      name: "News",
      icon: "🗞️",
    });
    assert.deepEqual(savedStory?.bookmark_tags, ["daily"]);
    assert.ok((await findBookmark(direct.id))?.read_at);
    await database().query(
      "UPDATE feed_items SET reader_text='A permanent feed entry' WHERE id=$1",
      [other.id],
    );
    const saved = await feedActions.save({
      request: new Request("http://localhost/feeds?/save", {
        method: "POST",
        headers: { "sec-ch-ua-mobile": "?1" },
        body: new URLSearchParams({ item: other.id, destination: "queue" }),
      }),
    } as Parameters<typeof feedActions.save>[0]);
    assert.deepEqual(saved, { message: "Saved to Read later." });
    const queued = await saveBookmark({ url: secondArticle });
    assert.equal(queued.created, false);
    const savedFromFeed = await findBookmark(queued.id);
    assert.equal(savedFromFeed?.read_at, null);
    assert.equal(savedFromFeed?.added_via, "feed");
    assert.equal(savedFromFeed?.added_feed_title, "Example");
    assert.equal(savedFromFeed?.added_device, "mobile");
    const { rows } = await database().query(
      "SELECT bookmark_id FROM jobs WHERE type = 'article_capture' AND bookmark_id IN ($1, $2)",
      [direct.id, queued.id],
    );
    assert.equal(rows.length, 0);
    const beforeRemoval = (await accountUsage()).find(
      ({ id }) => id === subscriber,
    );
    assert.equal(beforeRemoval?.feeds, 1);
    assert.ok(beforeRemoval && beforeRemoval.feed_bytes > 0);
    assert.deepEqual(await removeFeed(feed.id), { message: "Feed removed." });
    const afterRemoval = (await accountUsage()).find(
      ({ id }) => id === subscriber,
    );
    assert.equal(afterRemoval?.feeds, 0);
    assert.equal(afterRemoval?.feed_bytes, 0);
    assert.ok(await findBookmark(direct.id));
    assert.equal((await findBookmark(queued.id))?.added_feed_title, "Example");
    assert.equal(
      (await savedFeedItem(queued.id))?.item.text,
      "A permanent feed entry",
    );
    assert.ok(await subscribeToFeed(feedUrl));
    const importForm = new FormData();
    importForm.set(
      "file",
      new File(
        [
          `<opml version="2.0"><body><outline type="rss" xmlUrl="${feedUrl}" /></body></opml>`,
        ],
        "subscriptions.opml",
      ),
    );
    const result = await importActions.importOpml({
      request: new Request("http://localhost/import?/importOpml", {
        method: "POST",
        body: importForm,
      }),
      locals: { account: { id: subscriber } },
    } as Parameters<typeof importActions.importOpml>[0]);
    assert.deepEqual(result, {
      message: "Imported 0 feeds. Skipped 1 already followed or repeated.",
      issues: [],
    });
    assert.ok(await createFeedFolder("TECH"));
    const [originalFolder] = await listFeedFolders();
    const imported = await subscribeToFeeds([
      { url: feedUrl, title: "Do not overwrite", folder: "Skipped folder" },
      ...Array.from({ length: 50 }, (_, index) => ({
        url: `https://example.org/feed-${index}`,
        title: `Feed ${index}`,
        folder: index === 1 ? "Science" : index % 2 ? "Tech" : "tech",
      })),
    ]);
    assert.equal(imported.inserted.length, 49);
    assert.equal(imported.existing, 1);
    assert.equal(imported.overLimit, 1);
    const inbox = await feedInbox(null, "all", 1);
    assert.equal(inbox.subscriptions.length, 50);
    assert.equal(inbox.folders.length, 2);
    assert.ok(
      inbox.folders.some(
        ({ id, name }) => id === originalFolder.id && name === "TECH",
      ),
    );
    const science = inbox.folders.find(({ name }) => name === "Science");
    assert.ok(science);
    assert.equal(
      inbox.subscriptions.find(({ title }) => title === "Feed 1")?.folder_id,
      science.id,
    );
    const opml = await exportFeedOpml();
    assert.ok(opml.includes(`xmlUrl="${feedUrl}"`));
    assert.match(opml, /<outline text="tech">/i);
    assert.ok(!opml.includes(article));
    assert.equal(
      inbox.subscriptions.filter(
        ({ folder_id }) => folder_id === originalFolder.id,
      ).length,
      48,
    );
    assert.equal(
      inbox.subscriptions.find(({ url }) => url === feedUrl)?.title,
      "",
    );
    assert.ok(inbox.subscriptions.some(({ title }) => title === "Feed 0"));
    assert.equal(inbox.items.length, 0);
  });
  const hideFixtures = await withLibrary(ownerId, async () => {
    const target = await subscribeToFeed("https://example.org/hide-rule");
    const outside = await subscribeToFeed("https://example.org/outside-rule");
    assert.ok(target && outside);
    const seed = (
      feed: string,
      title: string,
      summary: string,
      hours: number,
    ) =>
      database()
        .query<{ id: string }>(
          `INSERT INTO feed_items (feed_id, title, summary, item_key, url_digest, url, published_at)
         VALUES ($1, $2, $3, decode(md5($2), 'hex'), decode(md5($2), 'hex'),
           'https://example.org/items/' || md5($2), now() - $4::int * interval '1 hour') RETURNING id`,
          [feed, title, summary, hours],
        )
        .then(({ rows }) => rows[0].id);
    const science = await seed(target, "Science update", "", 0);
    const shopping = await seed(target, "BLACK—Friday deals", "", 1);
    const sponsored = await seed(
      target,
      "Weekend guide",
      "A sponsored feature",
      2,
    );
    const books = await seed(target, "Unsponsored books", "", 3);
    const split = await seed(target, "Black", "Friday", 4);
    const otherFeed = await seed(outside, "Black Friday deals", "", 1);
    await markFeedItem(sponsored, true);

    const draft = {
      name: "Shopping promos",
      terms: "Black Friday\nsponsored",
      scopes: [`feed:${target}`],
      titleOnly: false,
      expiresOn: "",
    };
    const parsed = parseFeedHideDraft(draft);
    assert.ok(!("error" in parsed));
    assert.equal((await previewFeedHideRule(parsed, true)).count, 1);
    const preview = await previewFeedHideRule(parsed, false);
    assert.equal(preview.count, 2);
    assert.equal(preview.unread, 1);
    assert.equal(preview.alreadyHidden, 0);
    assert.deepEqual(
      preview.examples.map(({ id, term }) => [id, term]),
      [
        [shopping, "Black Friday"],
        [sponsored, "sponsored"],
      ],
    );
    const booleanDraft = {
      ...draft,
      boolean: true,
      terms: '(Weekend AND sponsored) OR "Black Friday"',
    };
    const booleanRule = parseFeedHideDraft(booleanDraft);
    assert.ok(!("error" in booleanRule));
    assert.equal((await previewFeedHideRule(booleanRule, true)).count, 1);
    assert.deepEqual(
      (await previewFeedHideRule(booleanRule, false)).examples.map(
        ({ id }) => id,
      ),
      [shopping, sponsored],
    );
    assert.equal(
      await saveFeedHideRule(null, booleanDraft, booleanRule, null),
      "saved",
    );
    const [booleanSaved] = await listFeedHideRules();
    assert.equal(booleanSaved.expression, booleanDraft.terms);
    const booleanHidden = await feedInbox(
      target,
      "all",
      1,
      undefined,
      null,
      null,
      true,
    );
    assert.deepEqual(
      booleanHidden.items.map(({ id }) => id),
      [shopping, sponsored],
    );
    const snapshotAt = new Date(Date.now() + 1000);
    const readSnapshot = () =>
      feedReadingItem(
        science,
        target,
        undefined,
        null,
        "all",
        null,
        snapshotAt,
      );
    assert.equal((await readSnapshot())?.next_id, books);
    const titleDraft = {
      ...booleanDraft,
      titleOnly: true,
      terms: "(Unsponsored AND books) OR (Weekend AND sponsored)",
    };
    const titleRule = parseFeedHideDraft(titleDraft);
    assert.ok(!("error" in titleRule));
    assert.equal(
      await saveFeedHideRule(booleanSaved.id, titleDraft, titleRule, null),
      "saved",
    );
    assert.equal((await readSnapshot())?.next_id, split);
    assert.deepEqual(
      (
        await feedInbox(target, "all", 1, undefined, null, null, true)
      ).items.map(({ id }) => id),
      [books],
    );
    assert.equal(await removeFeedHideRule(booleanSaved.id), true);

    assert.equal(await saveFeedHideRule(null, draft, parsed, null), "saved");
    const [rule] = await listFeedHideRules();
    const ruleUrl = new URL("http://localhost/feeds/rules?/preview&new=1");
    const previewEditedRule = (terms: string) =>
      hideRuleActions.preview({
        url: ruleUrl,
        locals: { account: { id: ownerId } },
        request: new Request(ruleUrl, {
          method: "POST",
          body: new URLSearchParams({
            name: draft.name,
            scope: draft.scopes[0],
            terms,
            titleOnly: "0",
            boolean: "1",
          }),
        }),
      } as Parameters<typeof hideRuleActions.preview>[0]);
    const edited = await previewEditedRule(
      '("Black Friday" OR "Cyber Monday")',
    );
    assert.ok(!isActionFailure(edited) && "preview" in edited);
    assert.equal(edited.preview?.count, 1);
    assert.equal(edited.preview?.alreadyHidden, 1);
    assert.equal(edited.preview?.examples[0].id, shopping);

    const visible = await feedInbox(target, "all", 1);
    const hidden = await feedInbox(
      target,
      "all",
      1,
      undefined,
      null,
      null,
      true,
    );
    assert.equal(visible.matchingCount, 3);
    assert.equal(
      visible.subscriptions.find(({ id }) => id === target)?.matchingCount,
      3,
    );
    assert.equal(
      hidden.subscriptions.find(({ id }) => id === target)?.matchingCount,
      2,
    );
    assert.equal(await feedUnreadCount(target), 3);
    const badge = () => feedUnreadBadge({ feed: target, folder: null });
    assert.deepEqual(await badge(), { count: 3, elsewhere: false });
    assert.deepEqual(
      visible.items.map(({ id }) => id),
      [science, books, split],
    );
    assert.deepEqual(
      hidden.items.map(({ id }) => id),
      [shopping, sponsored],
    );
    assert.deepEqual(hidden.items[0].hidden_by, ["Shopping promos"]);
    assert.equal(hidden.matchingUnread, 0);
    assert.equal(
      (await feedInbox(outside, "unread", 1)).items[0]?.id,
      otherFeed,
    );

    const listedAt = new Date(Date.now() + 1000);
    const read = await feedReadingItem(
      science,
      target,
      undefined,
      null,
      "unread",
      null,
      listedAt,
    );
    assert.equal(read?.list_total, 3);
    assert.equal(read?.next_id, books);
    assert.equal(await markAllFeedItemsRead(target), 3);
    assert.deepEqual(await badge(), { count: 1, elsewhere: true });
    assert.equal((await feedReadingItem(shopping, target))?.read_at, null);

    await seed(target, "New Black Friday specials", "", 0);
    assert.equal(
      (await feedInbox(target, "all", 1, undefined, null, null, true))
        .matchingCount,
      3,
    );
    assert.equal(await keepFeedItemVisible(shopping, true), true);
    assert.equal((await feedInbox(target, "unread", 1)).items[0]?.id, shopping);
    assert.equal(await keepFeedItemVisible(shopping, false), true);
    assert.equal(await setFeedHideRuleEnabled(rule.id, false), true);
    assert.equal(await feedUnreadCount(target), 2);
    assert.equal(await setFeedHideRuleEnabled(rule.id, true), true);
    assert.equal(await feedUnreadCount(target), 0);
    assert.equal(
      await saveFeedHideRule(
        rule.id,
        { ...draft, expiresOn: "2000-01-01" },
        parsed,
        "Europe/Oslo",
      ),
      "saved",
    );
    assert.equal((await listFeedHideRules())[0].expired, true);
    assert.equal(await feedUnreadCount(target), 2);

    assert.equal(await createFeedFolder("Promotions"), true);
    const folder = (await listFeedFolders()).find(
      ({ name }) => name === "Promotions",
    )!.id;
    const folderDraft = { ...draft, scopes: [`folder:${folder}`] };
    const folderRule = parseFeedHideDraft(folderDraft);
    assert.ok(!("error" in folderRule));
    assert.equal(
      await saveFeedHideRule(rule.id, folderDraft, folderRule, null),
      "saved",
    );
    assert.equal((await previewFeedHideRule(folderRule, false)).count, 0);
    assert.equal(await moveFeedSubscriptions([outside], folder), 1);
    assert.equal((await previewFeedHideRule(folderRule, false)).count, 1);
    assert.equal(await feedUnreadCount(outside), 0);
    assert.equal(await feedUnreadCount(target), 2);
    const multiDraft = {
      ...draft,
      scopes: [`feed:${target}`, `folder:${folder}`],
    };
    const multiRule = parseFeedHideDraft(multiDraft);
    assert.ok(!("error" in multiRule));
    assert.equal((await previewFeedHideRule(multiRule, false)).count, 4);
    assert.equal(
      await saveFeedHideRule(rule.id, multiDraft, multiRule, null),
      "saved",
    );
    const [multiSaved] = await listFeedHideRules();
    assert.deepEqual(multiSaved.feed_ids, [target]);
    assert.deepEqual(multiSaved.folder_ids, [folder]);
    assert.equal(await feedUnreadCount(target), 0);
    assert.equal(await feedUnreadCount(outside), 0);
    assert.equal(await badge(), null);
    return { rule: rule.id, item: shopping };
  });

  await withLibrary(subscriber, async () => {
    assert.deepEqual(await listFeedHideRules(), []);
    assert.equal(await keepFeedItemVisible(hideFixtures.item, true), false);
    assert.equal(await removeFeedHideRule(hideFixtures.rule), false);
  });
  assert.equal(
    await withLibrary(ownerId, () => removeFeedHideRule(hideFixtures.rule)),
    true,
  );

  await withLibrary(ownerId, async () => {
    const retentionUrl = "https://retention.example.org/feed";
    const id = await subscribeToFeed(retentionUrl);
    assert.ok(id);
    const articleUrl = (key: string) => `https://retention.example.org/${key}`;
    const check = async (
      keys: string[] | null,
      superseded?: "success" | "failure",
    ) => {
      await database().query(
        "UPDATE feed_subscriptions SET next_refresh_at = now() WHERE id = $1",
        [id],
      );
      const result = await refreshDueFeeds(
        signal,
        async (url) => {
          if (superseded) {
            await database().query(
              "UPDATE feed_subscriptions SET next_refresh_at = now() + interval '1 hour' WHERE id = $1",
              [id],
            );
            if (superseded === "failure") {
              throw new Error("Stale download failed");
            }
          }
          const items =
            keys
              ?.map(
                (key) =>
                  `<item><guid>${key}</guid><title>${key}</title><link>${articleUrl(
                    key,
                  )}</link></item>`,
              )
              .join("") ?? "";
          return {
            url,
            source: Buffer.from(`<rss><channel>${items}</channel></rss>`),
            contentType: "application/rss+xml",
            encoding: "identity",
            transferredBytes: 0,
            notModified: keys === null,
            headers: {},
          };
        },
        { feed: id },
      );
      assert.equal(result.checked, superseded ? 0 : 1);
      assert.equal(result.failed, 0);
    };
    const keys = ["expired", "recently-read", "old-unread"];
    await check(keys);
    const bookmark = await saveBookmark({ url: articleUrl("expired") });
    await database().query(
      `UPDATE feed_items SET published_at = now() - interval '90 days',
        read_at = CASE title
          WHEN 'expired' THEN now() - interval '30 days'
          WHEN 'recently-read' THEN now() - interval '29 days'
        END
       WHERE feed_id = $1`,
      [id],
    );
    const titles = async (status: "all" | "read" | "unread") =>
      (await feedInbox(id, status, 1)).items.map(({ title }) => title).sort();
    await check(null);
    assert.deepEqual(await titles("read"), ["recently-read"]);
    assert.deepEqual(await titles("unread"), ["old-unread"]);
    await check([...keys, "new"]);
    assert.deepEqual(await titles("all"), [
      "new",
      "old-unread",
      "recently-read",
    ]);
    assert.equal((await findBookmark(bookmark.id))?.read_at, null);

    const rememberedKeys = async () =>
      (
        await database().query<{ count: number }>(
          "SELECT cardinality(expired_item_keys) AS count FROM feed_subscriptions WHERE id = $1",
          [id],
        )
      ).rows[0].count;
    assert.equal(await rememberedKeys(), 1);
    await check(["old-unread", "recently-read", "new"]);
    assert.equal(await rememberedKeys(), 0);

    // Leave enough rows to trigger retention if a stale worker prunes the feed.
    await database().query(
      `INSERT INTO feed_items (feed_id, title, summary, item_key, url_digest, url)
       SELECT $1, 'Fixture ' || n, '', decode(md5(n::text), 'hex'), decode(md5(n::text), 'hex'),
         'https://retention.example.org/' || n FROM generate_series(1, 501) n`,
      [id],
    );
    const count = async () => (await feedInbox(id, "all", 1)).matchingCount;
    const before = await count();
    assert.ok(before > 500);
    const window = (page: number) =>
      feedInbox(id, "all", page, undefined, null, null, false, 3);
    const first = await window(1);
    const shifted = await window(2);
    assert.equal(first.items.length, 90);
    assert.equal(shifted.items.length, 90);
    assert.equal(shifted.hasNext, true);
    assert.equal(shifted.matchingCount, before);
    assert.deepEqual(first.items.slice(30), shifted.items.slice(0, 60));
    assert.equal(
      new Set([...first.items, ...shifted.items].map((item) => item.id)).size,
      120,
    );
    await check(["stale"], "success");
    await check(["stale"], "failure");
    assert.equal(await count(), before);
    await check(["fresh"]);
    assert.equal(await count(), 500);
    assert.ok(await unsubscribeFromFeed(id));
  });

  const sharedUrl = "https://shared.example.net/feed.xml";
  const otherSubscriber = "67062de3-9162-40ba-91b7-c63405af9895";
  const recentSubscriber = "dac8e38b-4d67-4dd5-8102-00fa90553830";
  const db = database();
  await db.query(
    "INSERT INTO app_users (id, name, role) VALUES ($1, 'Other subscriber', 'member'), ($2, 'Recent subscriber', 'member')",
    [otherSubscriber, recentSubscriber],
  );
  const ownerFeed = await withLibrary(otherSubscriber, () =>
    subscribeToFeed(sharedUrl),
  );
  const memberFeed = await withLibrary(recentSubscriber, () =>
    subscribeToFeed(sharedUrl),
  );
  assert.ok(ownerFeed && memberFeed);
  await db.query(
    "UPDATE feed_subscriptions SET next_refresh_at = now() + interval '1 day' WHERE id <> ALL($1::uuid[])",
    [[ownerFeed, memberFeed]],
  );
  await db.query(
    "UPDATE feed_subscriptions SET refreshed_at = now() - interval '2 hours' WHERE id = $1",
    [memberFeed],
  );
  let sharedDownloads = 0;
  const publicFeed = (url: string) => {
    assert.equal(url, sharedUrl);
    sharedDownloads++;
    return Promise.resolve({
      url,
      source: Buffer.from(
        "<rss><channel><title>Shared feed</title><item><guid>one</guid><title>One</title><link>https://shared.example.net/one</link></item></channel></rss>",
      ),
      contentType: "application/rss+xml",
      encoding: "identity",
      transferredBytes: 0,
      notModified: false,
      headers: { "cache-control": "public, max-age=120" },
    });
  };
  await Promise.all([
    refreshOverdueFeeds(signal, publicFeed),
    refreshOverdueFeeds(signal, publicFeed),
  ]);
  const [ownerItem] = await withLibrary(
    otherSubscriber,
    async () => (await feedInbox(ownerFeed, "unread", 1)).items,
  );
  assert.ok(ownerItem);
  await withLibrary(otherSubscriber, () => markFeedItem(ownerItem.id, true));
  assert.equal(
    (await withLibrary(recentSubscriber, () => feedInbox(memberFeed, "all", 1)))
      .items.length,
    0,
  );
  await withLibrary(recentSubscriber, () =>
    refreshDueFeeds(signal, publicFeed),
  );
  const [memberItem] = await withLibrary(
    recentSubscriber,
    async () => (await feedInbox(memberFeed, "unread", 1)).items,
  );
  assert.equal(memberItem.title, ownerItem.title);
  assert.notEqual(memberItem.id, ownerItem.id);
  assert.equal(sharedDownloads, 1);
  await db.query(
    "UPDATE feed_subscriptions SET last_attempted_at = now() - interval '3 minutes' WHERE id = $1",
    [memberFeed],
  );
  const onDemand = await withLibrary(recentSubscriber, async () => {
    assert.equal((await refreshDueFeeds(signal, publicFeed)).checked, 0);
    return await refreshDueFeeds(signal, publicFeed, {}, "manual");
  });
  assert.equal(onDemand.checked, 1);
  assert.equal(sharedDownloads, 2);
  assert.equal(
    (
      await withLibrary(recentSubscriber, () =>
        refreshDueFeeds(signal, publicFeed, {}, "manual"),
      )
    ).checked,
    0,
  );

  const failingUrl = "https://unavailable.example.net/rss";
  const failingFeed = await withLibrary(otherSubscriber, () =>
    subscribeToFeed(failingUrl),
  );
  const disabledFeed = await withLibrary(recentSubscriber, () =>
    subscribeToFeed("https://disabled.example.net/rss"),
  );
  assert.ok(failingFeed && disabledFeed);
  await db.query("UPDATE app_users SET disabled_at = now() WHERE id = $1", [
    recentSubscriber,
  ]);
  let attempts = 0;
  const unreachable = (url: string) => {
    assert.equal(url, failingUrl);
    attempts++;
    return Promise.reject(new Error("Publisher unavailable"));
  };
  await refreshOverdueFeeds(signal, unreachable);
  await refreshOverdueFeeds(signal, unreachable);
  assert.equal(attempts, 1);
  const { rows } = await db.query(
    `SELECT id, refreshed_at, refresh_error, last_attempted_at,
       next_refresh_at > now() AS backed_off
     FROM feed_subscriptions WHERE id = ANY($1::uuid[])`,
    [[failingFeed, disabledFeed]],
  );
  const failed = rows.find(({ id }) => id === failingFeed);
  assert.ok(failed?.refresh_error);
  assert.equal(failed.refreshed_at, null);
  assert.equal(failed.backed_off, true);
  assert.equal(
    rows.find(({ id }) => id === disabledFeed)?.last_attempted_at,
    null,
  );

  console.log(
    "Feed refresh, saved reading state, account isolation, and capture destinations passed.",
  );
} finally {
  await database().end();
}
