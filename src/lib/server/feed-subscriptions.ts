import { saveInput } from "../bookmark-input.ts";

export interface NewFeedSubscription {
  url: string;
  title?: string;
  folder?: string;
}

export function subscriptionUrl(value: unknown) {
  if (typeof value !== "string" || value.length > 4096) return null;
  const padding = /[\s\u200B\u200E\u200F\u2060]/u;
  let start = 0;
  let end = value.length;
  while (start < end && padding.test(value[start])) start++;
  while (end > start && padding.test(value[end - 1])) end--;
  const text = value.slice(start, end);
  if (/[\t\r\n]/u.test(text)) return null;
  const link =
    /^\[[^\]\r\n]+\]\((https?:\/\/\S+)\)$/i.exec(text)?.[1] ??
    /^<(https?:\/\/[^<>\s]+)>$/i.exec(text)?.[1] ??
    text;
  const input = saveInput.safeParse({ url: link });
  if (!input.success) return null;
  const url = new URL(input.data.url);
  url.hash = "";
  return url.port || url.href.length > 4096 ? null : url.href;
}
