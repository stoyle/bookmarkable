export const readerAssetsCookie = "bookmarkable-reader-assets";
export const legacyPrivateReaderCookie = "bookmarkable-private-reader";
export const originalDirectParam = "direct";

export const assetModes = [
  {
    value: "proxied",
    shortcut: "2",
    label: "Proxied",
    detail: "Load publisher assets through Bookmarkable",
  },
  {
    value: "private",
    shortcut: "1",
    label: "Private",
    detail: "Read without publisher assets",
  },
  {
    value: "direct",
    shortcut: "3",
    label: "Direct",
    detail: "Load publisher assets from their source",
  },
] as const;

export type ReaderAssets = (typeof assetModes)[number]["value"];

export function readerAssets(value: unknown): ReaderAssets | undefined {
  return assetModes.find((mode) => mode.value === value)?.value;
}

export function readerAssetShortcuts(
  picker: () => HTMLDetailsElement | undefined,
) {
  return Object.fromEntries(assetModes.map(({ shortcut, value }) => [
    shortcut,
    () => {
      const button = picker()?.querySelector<HTMLButtonElement>(
        `button[name="mode"][value="${value}"][aria-pressed="false"]`,
      );
      if (!button || button.disabled) return false;
      button.click();
      return true;
    },
  ]));
}
export function switchReaderLayout(picker?: HTMLDetailsElement) {
  const button = picker?.querySelector<HTMLButtonElement>(
    'button[name="style"][aria-pressed="false"]',
  );
  if (!button || button.disabled) return false;
  button.click();
}

export const originalFrameReadyEvent = "bookmarkable-original-ready";
export const originalFallbackParam = "original-fallback";
export const feedFrameFailureEvent = "bookmarkable-feed-unavailable";
