import { githubItemTitle } from "./github-title.ts";

export function bookmarkTitle(title: string, url: string) {
  if (title && title !== url) return title;
  const github = githubItemTitle(url, "");
  if (github) return github;
  const { hostname, pathname } = new URL(url);
  // News URLs can end with a route marker and an ID after the headline.
  let fallback = hostname;
  for (let part of pathname.split("/").reverse()) {
    try {
      part = decodeURIComponent(part);
    } catch {
      // An invalid escape can still be shown as text.
    }
    const label = part.replace(/[-_]+/g, " ").trim();
    if (!/\p{L}/u.test(label)) continue;
    if (label.length > 1) return label.slice(0, 120).toWellFormed();
    fallback = label;
  }
  return fallback;
}
