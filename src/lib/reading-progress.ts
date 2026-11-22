// The live view has a position of its own without storing an article version.
export const liveProgressVersion = 0;
export const maximumReadingOffset = 10_000_000;

export interface ReadingPosition {
  offset: number;
  extent: number | null;
}

export function readingOffset(value: unknown) {
  if (
    typeof value !== "number" &&
    (typeof value !== "string" || !/^\d+$/.test(value))
  ) return null;
  const pixels = Number(value);
  return Number.isSafeInteger(pixels) && pixels >= 0 &&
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
    Math.abs(savedExtent - extent) > Math.max(120, savedExtent * .12)
  ) {
    return Math.round(Math.min(1, offset / savedExtent) * extent);
  }
  return Math.min(offset, extent);
}

export function progressPercent(offset: number, extent: number) {
  if (extent <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round(offset / extent * 100)));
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
  return current > previous && viewport < documentHeight &&
    current + viewport >= documentHeight - 4;
}
