import type { ReaderStyle } from "./reader-style.ts";

// The live view has a position of its own without storing an article version.
export const liveProgressVersion = 0;
export const maximumReadingOffset = 10_000_000;

export interface ReadingPosition {
  offset: number;
  extent: number | null;
}

export type ReadingObservation = {
  id: string;
  from: string;
  version: number;
  layout: ReaderStyle;
  offset: number;
  extent: number;
  observedAt: number;
};

export async function postReadingPosition(
  position: ReadingObservation,
  navigation?: Promise<void>,
  send = fetch,
) {
  const [response] = await Promise.all([
    send(`/read/${position.id}/progress`, {
      method: "POST",
      body: new URLSearchParams({
        from: position.from,
        version: String(position.version),
        layout: position.layout,
        offset: String(position.offset),
        extent: String(position.extent),
        observedAt: String(position.observedAt),
      }),
      keepalive: true,
    }),
    navigation,
  ]);
  return response.ok;
}

export function readingOffset(value: unknown) {
  if (
    typeof value !== "number" &&
    (typeof value !== "string" || !/^\d+$/.test(value))
  )
    return null;
  const pixels = Number(value);
  return Number.isSafeInteger(pixels) &&
    pixels >= 0 &&
    pixels <= maximumReadingOffset
    ? pixels
    : null;
}

export function restoredOffset(
  position: ReadingPosition | null,
  extent: number,
) {
  if (!position || extent <= 0) return 0;
  const { offset, extent: savedExtent } = position;
  if (
    savedExtent &&
    Math.abs(savedExtent - extent) > Math.max(120, savedExtent * 0.12)
  ) {
    return Math.round(Math.min(1, offset / savedExtent) * extent);
  }
  return Math.min(offset, extent);
}

export function progressPercent(offset: number, extent: number) {
  if (extent <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((offset / extent) * 100)));
}

export function readingWordCount(text: string | null | undefined) {
  return text?.match(/\S+/g)?.length ?? 0;
}

export function estimatedReadingMinutes(text: string | null | undefined) {
  const words = readingWordCount(text);
  return words ? Math.ceil(words / 230) : null;
}

export function scrolledToEnd(
  previous: number,
  current: number,
  viewport: number,
  documentHeight: number,
) {
  return (
    current > previous &&
    viewport < documentHeight &&
    current + viewport >= documentHeight - 4
  );
}
