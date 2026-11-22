export const assetBlockReasons = {
  tracker_domain: "Bookmarkable’s tracker filter skipped these resources.",
  threat_domain: "Bookmarkable’s security filter skipped these resources.",
  publisher_opt_out: "The publisher’s opt-out covers these resources.",
  robots_disallowed: "The publisher’s robots.txt rules block these resources.",
  robots_unavailable:
    "Bookmarkable couldn’t check the publisher’s robots.txt rules.",
};

export type AssetBlockReason = keyof typeof assetBlockReasons;

export interface BlockedReaderAsset {
  hostname: string;
  reason: AssetBlockReason;
}

export const assetNoticeTitle = "Some page resources didn’t load";

export function assetNoticeDetail(blocked: readonly BlockedReaderAsset[]) {
  const reason = blocked[0]?.reason;
  if (reason && blocked.every((asset) => asset.reason === reason)) {
    return assetBlockReasons[reason];
  }
  return "Images, fonts, or parts of the layout may be missing.";
}
