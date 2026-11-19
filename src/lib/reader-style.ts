export type ReaderStyle = "reader" | "original";

export const readerStyleCookie = "bookmarkable-reader-style";
export const privateReaderCookie = "bookmarkable-private-reader";
export const readerProgressCookie = "bookmarkable-show-progress";

export function readerStyle(value: unknown) {
  return value === "reader" || value === "original" ? value : undefined;
}

export function preferredReaderStyle(explicit: unknown, preference: unknown) {
  return readerStyle(explicit) ?? readerStyle(preference) ?? "original";
}
