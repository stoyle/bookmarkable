import { captureInput } from "./bookmark-input.ts";

const sharePrefix = "share=";

export function shareCapturePrefix(origin: string) {
  return `${origin}/capture#${sharePrefix}`;
}

export function captureFragment(fragment: string) {
  const value = fragment.slice(1);
  if (value.startsWith(sharePrefix)) {
    let url = "";
    try {
      url = decodeURIComponent(value.slice(sharePrefix.length));
    } catch {
      // A malformed shared URL is handled by the standard input validation.
    }
    return { shared: true, input: captureInput.safeParse({ url }) };
  }
  const params = new URLSearchParams(value);
  return {
    shared: false,
    input: captureInput.safeParse({
      url: params.get("url") ?? "",
      title: params.get("title") || undefined,
      quote: params.get("quote") || undefined,
    }),
  };
}
