import { githubItemTitle } from "./github-title.ts";

export function bookmarkTitle(title: string, url: string) {
  if (title && title !== url) return title;
  const github = githubItemTitle(url, "");
  if (github) return github;
  const { hostname, pathname } = new URL(url);
  const segments = pathname.split("/").filter(Boolean);
  const last = segments.findLast((part) => !/^\d+$/.test(part)) ?? "";
  let label = last;
  try {
    label = decodeURIComponent(last);
  } catch {
    // An invalid escape can still be shown as text.
  }
  label = label.replace(/[-_]+/g, " ").trim();
  return /\p{L}/u.test(label) ? label.slice(0, 120) : hostname;
}
