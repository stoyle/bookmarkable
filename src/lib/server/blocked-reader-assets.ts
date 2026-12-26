import {
  type AssetBlockReason,
  assetBlockReasons,
  assetNoticeDetail,
  assetNoticeTitle,
  type BlockedReaderAsset,
} from "../reader-asset-notice.ts";

export function recordBlockedAsset(
  blocked: BlockedReaderAsset[],
  hostname: string,
  reason: string,
) {
  if (
    blocked.length < 8 &&
    Object.hasOwn(assetBlockReasons, reason) &&
    !blocked.some(
      (asset) => asset.hostname === hostname && asset.reason === reason,
    )
  ) {
    blocked.push({ hostname, reason: reason as AssetBlockReason });
  }
}

export function prependSnapshotAssetNotice(
  head: Element,
  body: Element,
  blocked: readonly BlockedReaderAsset[],
) {
  if (!blocked.length) return;
  const document = body.ownerDocument;
  const notice = document.createElement("aside");
  notice.className = "bookmarkable-asset-notice";
  notice.setAttribute("aria-label", assetNoticeTitle);
  const title = document.createElement("strong");
  title.textContent = assetNoticeTitle;
  const detail = document.createElement("p");
  detail.textContent = assetNoticeDetail(blocked);
  const disclosure = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "Affected domains";
  const list = document.createElement("ul");
  for (const { hostname, reason } of blocked) {
    const item = document.createElement("li");
    item.textContent = `${hostname} — ${assetBlockReasons[reason]}`;
    list.append(item);
  }
  disclosure.append(summary, list);
  notice.append(title, detail, disclosure);
  body.prepend(notice);

  const style = document.createElement("style");
  style.textContent = `
    .bookmarkable-asset-notice {
      box-sizing: border-box;
      inline-size: min(calc(100% - 24px), 44rem);
      margin: 12px auto;
      padding: 12px 14px;
      border: 1px solid #75808d;
      border-radius: 10px;
      background: #f1f5f9;
      color: #253446;
      font: 14px/1.5 system-ui, sans-serif;
      text-align: start;
      overflow-wrap: anywhere;
    }
    .bookmarkable-asset-notice p { margin: 3px 0 0; font: inherit; color: inherit; }
    .bookmarkable-asset-notice summary { cursor: pointer; width: fit-content; padding: 6px 0; }
    .bookmarkable-asset-notice ul { margin: 0; padding-inline-start: 20px; }
    @media (prefers-color-scheme: dark) {
      .bookmarkable-asset-notice { background: #202a36; color: #e6edf4; }
    }
  `;
  head.append(style);
}
