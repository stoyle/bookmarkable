import { captureInput } from "./bookmark-input.ts";

const sharePrefix = "share=";

export function captureBookmarklet(
  origin: string,
  target: "popup" | "new-tab" = "popup",
) {
  const captureUrl = JSON.stringify(origin + "/capture#");
  const navigate = target === "popup"
    ? `window.open(${captureUrl}+p,"bookmarkable-capture","popup,noopener,noreferrer,width=460,height=260")`
    : 'const a=document.createElement("a");' +
      `a.href=${captureUrl}+p;a.target="_blank";a.rel="noopener noreferrer";` +
      "a.hidden=true;document.documentElement.append(a);a.click();a.remove()";
  const script = "(()=>{" +
    "const p=new URLSearchParams({url:location.href,title:document.title.slice(0,500)});" +
    'const q=String(window.getSelection()||"").trim().slice(0,2000);if(q)p.set("quote",q);' +
    navigate + "})()";
  // Keep the capture URL's hash inside the script when browsers store the bookmark.
  return "javascript:" + encodeURIComponent(script);
}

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
    return {
      shared: true,
      sameTab: false,
      input: captureInput.safeParse({ url }),
    };
  }
  const params = new URLSearchParams(value);
  return {
    shared: false,
    // Existing same-tab bookmarklets still return to the source page.
    sameTab: params.get("sameTab") === "1",
    input: captureInput.safeParse({
      url: params.get("url") ?? "",
      title: params.get("title") || undefined,
      quote: params.get("quote") || undefined,
    }),
  };
}
