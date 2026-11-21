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

export type FeedDay = ReturnType<typeof feedDay>;
