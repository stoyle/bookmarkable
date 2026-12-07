import { bookmarkId } from "#lib/bookmark-input.ts";
import { feedFolder } from "#lib/feed-folder.ts";
import {
  readFeedFilters,
  readFeedTopic,
  setFeedFilters,
} from "#lib/feed-view.ts";
import { feedDateRange } from "./feed-day.ts";

export function feedReadingView(url: URL, now = Date.now()) {
  const timestamp = Number(url.searchParams.get("listAt"));
  const resumed = Number.isSafeInteger(timestamp) && timestamp > 0 &&
    timestamp <= now;
  const listedAt = new Date(resumed ? timestamp : now);
  const { status, date } = readFeedFilters(url.searchParams);
  const feed = bookmarkId.safeParse(url.searchParams.get("feed")).data ?? null;
  const folder = feedFolder(url.searchParams.get("folder"));
  const topic = feed ? readFeedTopic(url.searchParams.get("topic")) : null;
  const day = feedDateRange(
    date,
    url.searchParams.get("tz"),
    Temporal.Instant.fromEpochMilliseconds(listedAt.getTime()),
  );
  const context = new URLSearchParams();
  if (feed) context.set("feed", feed);
  if (folder) context.set("folder", folder);
  if (topic) context.set("topic", topic);
  setFeedFilters(context, status, date);
  if (day && day.zone !== "UTC") context.set("tz", day.zone);
  const back = context.size ? `/feeds?${context}` : "/feeds";
  context.set("listAt", String(listedAt.getTime()));
  return {
    scope: { feed, folder, topic, day, listedAt, status },
    context: context.toString(),
    resumed,
    back,
  };
}
