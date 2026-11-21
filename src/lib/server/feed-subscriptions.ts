import { saveInput } from "../bookmark-input.ts";

export interface NewFeedSubscription {
  url: string;
  title?: string;
}

export function subscriptionUrl(value: unknown) {
  const input = saveInput.safeParse({ url: value });
  if (!input.success) return null;
  const url = new URL(input.data.url);
  url.hash = "";
  return url.port || url.href.length > 4096 ? null : url.href;
}
