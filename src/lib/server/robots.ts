export const crawlerName = "Bookmarkable";
const crawlerToken = crawlerName.toLowerCase();
const readerTokens = new Set([
  crawlerToken,
  "instapaper",
  "instaparser",
  "pocket",
  "pocketparser",
  "readwise",
  "wallabag",
]);

export function isReadingService(token: string) {
  return readerTokens.has(token);
}

function normalize(target: string) {
  return target.replace(
    /%[\dA-Fa-f]{2}|[^\x21-\x7e]/gu,
    (part) => {
      if (!part.startsWith("%")) return encodeURIComponent(part);
      const decoded = String.fromCharCode(parseInt(part.slice(1), 16));
      return /^[a-z\d._~-]$/i.test(decoded) ? decoded : part.toUpperCase();
    },
  );
}

interface Rule {
  allow: boolean;
  parts: string[];
  anchored: boolean;
  specificity: number;
}

function matches(rule: Rule, path: string) {
  const first = rule.parts[0];
  if (!path.startsWith(first)) return false;
  if (rule.parts.length === 1) return !rule.anchored || path === first;
  const limit = rule.parts.length - Number(rule.anchored);
  const last = rule.parts[limit] ?? "";
  if (!path.endsWith(last)) return false;
  const end = path.length - last.length;
  let offset = first.length;
  for (let index = 1; index < limit; index++) {
    const part = rule.parts[index];
    if (!part) continue;
    const found = path.indexOf(part, offset);
    if (found < 0) return false;
    offset = found + part.length;
  }
  return offset <= end;
}

export function parseRobots(source: string) {
  const byAgent = new Map<string, Rule[]>();
  const group = new Set<Rule[]>();
  let hasRules = false;
  for (const line of source.split(/\r\n?|\n/)) {
    const record = /^\s*([a-z-]+)\s*:\s*([^#]*)/i.exec(line);
    if (!record) continue;
    const field = record[1].toLowerCase();
    const value = record[2].trim();
    if (field === "user-agent") {
      if (!/^(?:[a-z_-]+|\*)$/i.test(value)) continue;
      if (hasRules) {
        group.clear();
        hasRules = false;
      }
      const token = value.toLowerCase();
      if (token === "*" || isReadingService(token)) {
        let rules = byAgent.get(token);
        if (!rules) {
          rules = [];
          byAgent.set(token, rules);
        }
        group.add(rules);
      }
      continue;
    }
    if (field !== "allow" && field !== "disallow") continue;
    hasRules = true;
    if (!group.size || !value.startsWith("/")) continue;
    const pattern = normalize(value);
    const anchored = pattern.endsWith("$");
    const rule = {
      allow: field === "allow",
      parts: (anchored ? pattern.slice(0, -1) : pattern).split(/\*+/),
      anchored,
      specificity: pattern.length,
    };
    for (const rules of group) rules.push(rule);
  }
  const ownRules = byAgent.get(crawlerToken);
  const ruleSets = ownRules ? [ownRules] : [...byAgent.values()];
  for (const rules of ruleSets) {
    rules.sort((a, b) =>
      b.specificity - a.specificity || Number(b.allow) - Number(a.allow)
    );
  }
  return (url: URL) => {
    const path = normalize(url.pathname + url.search);
    // Evaluate each service independently so one service's allowance cannot
    // override a restriction written for a separate service or for all crawlers.
    return ruleSets.every((rules) =>
      rules.find((rule) => matches(rule, path))?.allow ?? true
    );
  };
}
