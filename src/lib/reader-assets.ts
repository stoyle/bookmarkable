export const readerAssetsCookie = "bookmarkable-reader-assets";
export const legacyPrivateReaderCookie = "bookmarkable-private-reader";
export const originalDirectParam = "direct";

export const assetModes = [
  {
    value: "proxied",
    label: "Proxied",
    detail: "Load publisher assets through Bookmarkable",
  },
  {
    value: "private",
    label: "Private",
    detail: "Read without publisher assets",
  },
  {
    value: "direct",
    label: "Direct",
    detail: "Load publisher assets from their source",
  },
] as const;

export type ReaderAssets = (typeof assetModes)[number]["value"];

export function readerAssets(value: unknown): ReaderAssets | undefined {
  return assetModes.find((mode) => mode.value === value)?.value;
}
