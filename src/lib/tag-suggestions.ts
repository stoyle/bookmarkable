export function suggestTags(
  tags: readonly string[],
  draft: string,
  selected: readonly string[],
) {
  const query = draft.trim().toLowerCase();
  if (!query) return [];
  const used = new Set(selected.map((tag) => tag.toLowerCase()));
  const prefixes = [];
  const matches = [];
  for (const tag of tags) {
    const label = tag.toLowerCase();
    if (label === query || used.has(label)) continue;
    if (label.startsWith(query)) prefixes.push(tag);
    else if (label.includes(query)) matches.push(tag);
  }
  return [...prefixes, ...matches].slice(0, 8);
}
