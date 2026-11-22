import type { ReaderAssets } from "./reader-assets.ts";

export type ReaderStyle = "reader" | "original";

export const readerProgressCookie = "bookmarkable-show-progress";

export function readerStyle(value: unknown) {
  return value === "reader" || value === "original" ? value : undefined;
}

export function layoutForReaderMode(mode: ReaderAssets): ReaderStyle {
  return mode === "private" ? "reader" : "original";
}
