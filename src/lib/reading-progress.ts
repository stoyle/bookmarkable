export const minimumReadingOffset = 120;
export const maximumReadingOffset = 10_000_000;

export function readingOffset(value: unknown) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const pixels = Number(value);
  return Number.isSafeInteger(pixels) && pixels >= minimumReadingOffset &&
      pixels <= maximumReadingOffset
    ? pixels
    : null;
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
