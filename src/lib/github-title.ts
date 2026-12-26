export function githubItemTitle(url: string, title: string): string | null {
  const address = URL.parse(url);
  if (
    !address ||
    !["https:", "http:"].includes(address.protocol) ||
    !["github.com", "www.github.com"].includes(address.hostname) ||
    address.username ||
    address.password ||
    address.port
  )
    return null;
  const match =
    /^\/([A-Za-z0-9-]{1,39}\/[A-Za-z0-9_.-]{1,100})\/(issues|pull)\/([1-9]\d{0,19})\/?$/.exec(
      address.pathname,
    );
  if (!match) return null;

  const [, repo, kind, number] = match;
  const reference = `${repo} #${number}`;
  const clean = title.replaceAll("\0", " ").replace(/\s+/g, " ").trim();
  if (clean === reference || clean.startsWith(`${reference} · `)) return clean;

  const parts = clean.split(" · ");
  if (parts.at(-1)?.toLowerCase() === "github") parts.pop();
  const label = kind === "issues" ? "issue" : "pull request";
  if (
    parts.at(-1)?.toLowerCase() === repo.toLowerCase() &&
    parts.at(-2)?.toLowerCase() === `${label} #${number}`
  )
    parts.splice(-2);

  const name = parts.join(" · ");
  return name &&
    !/^(?:github\.com|page not found|sign in to github)$/i.test(name)
    ? `${reference} · ${name}`
    : reference;
}
