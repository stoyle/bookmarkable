import { isIP } from "node:net";
import { env } from "node:process";
import { isPublicAddress } from "./public-url.ts";

export function privateDomains() {
  return (env.MCP_PRIVATE_DOMAINS ?? "")
    .split(",")
    .map((domain) => domain.trim().toLowerCase().replace(/\.$/, ""))
    .filter((domain) => /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(domain));
}

const projectHosts = [
  "atlassian.net",
  "linear.app",
  "notion.so",
  "notion.site",
  "dev.azure.com",
  "app.asana.com",
  "trello.com",
];
const consoles = [
  "console.aws.amazon.com",
  "console.cloud.google.com",
  "portal.azure.com",
];
const secretKey =
  /^(?:(?:access|refresh|id|auth|api|session|private|client|xamz|xgoog|oauth)?(?:token|key|secret|signature|credential)|sig|password|passwd|session(?:id)?|authorization|auth|jwt|apikey|code|ticket|samlresponse)$/i;
const secretPath =
  /(?:^|\/)(?:reset[-_]?password|password[-_]?reset|magic[-_]?link|invite|token|join|verify|webhooks?)(?:\/|$)/i;

export function classifyPrivateLink(
  raw: string,
  title: string | null,
  error: string | null,
  domains: string[],
) {
  const url = URL.parse(raw);
  if (!url || !["https:", "http:"].includes(url.protocol)) return;
  const host = url.hostname
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/^\[|\]$/g, "");
  const matches = (domain: string) =>
    host === domain || host.endsWith("." + domain);
  const reasons: string[] = [];
  const internal = isIP(host)
    ? !isPublicAddress(host)
    : !host.includes(".") ||
      ["localhost", "local", "internal", "lan", "corp", "home.arpa"].some(
        matches,
      );
  if (internal) reasons.push("Local or non-public address");
  if (domains.some(matches)) reasons.push("Configured company domain");
  const sensitive = !!(
    url.username ||
    url.password ||
    secretPath.test(url.pathname) ||
    [
      ...url.searchParams.keys(),
      ...new URLSearchParams(url.hash.slice(1)).keys(),
    ].some((key) => secretKey.test(key.replace(/[-_.]/g, "")))
  );
  if (sensitive) reasons.push("Possible credentials or access link");
  const strong = reasons.length > 0;
  if (consoles.some(matches)) reasons.push("Cloud management console");
  if (error === "http_401") reasons.push("Recorded HTTP 401");
  const medium = reasons.length > 0;
  if (error === "http_403") reasons.push("Recorded HTTP 403");
  if (
    projectHosts.some(matches) ||
    /^(?:jira|confluence)\./.test(host) ||
    (["github.com", "gitlab.com", "bitbucket.org"].includes(host) &&
      /^\/[^/]+\/[^/]+/.test(url.pathname))
  ) {
    reasons.push("Project platform, possibly public");
  }
  if (!reasons.length) return;
  // Imported titles often default to the entire URL. Never echo credentials,
  // query strings, fragments or paths from those titles.
  const label =
    !sensitive &&
    title &&
    !/[/?#=&@]|[a-z0-9_-]{32}/i.test(title) &&
    ![...url.searchParams.values(), url.hash.slice(1)].some(
      (v) => v && title.includes(v),
    )
      ? title.slice(0, 180)
      : null;
  return {
    host,
    title: label,
    reasons,
    confidence: strong ? "high" : medium ? "medium" : "low",
  };
}
