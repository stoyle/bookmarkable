import type { FeedDate } from "../feed-view.ts";

export function feedDay(timeZone: string | null, now = Temporal.Now.instant()) {
  let zone = "UTC";
  if (timeZone && timeZone.length <= 100) {
    try {
      zone = new Intl.DateTimeFormat("en", { timeZone }).resolvedOptions()
        .timeZone;
    } catch {
      // Use UTC when a link specifies an unsupported time zone.
    }
  }
  const start = now.toZonedDateTimeISO(zone).startOfDay();
  return {
    zone,
    start: new Date(start.epochMilliseconds),
    end: new Date(start.add({ days: 1 }).startOfDay().epochMilliseconds),
  };
}

export type FeedDateRange = { zone: string; start: Date | null; end: Date };

export function feedDateRange(
  date: FeedDate,
  timeZone: string | null,
  now?: Temporal.Instant,
): FeedDateRange | undefined {
  if (date === "any") return;
  const day = feedDay(timeZone, now);
  return date === "today"
    ? day
    : { zone: day.zone, start: null, end: day.start };
}
