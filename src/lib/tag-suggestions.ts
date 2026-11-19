function tagToken(value: string, cursor: number) {
  const start = value.slice(0, cursor).lastIndexOf(",") + 1;
  const next = value.indexOf(",", cursor);
  return { start, end: next === -1 ? value.length : next };
}

export function suggestTags(
  tags: readonly string[],
  value: string,
  cursor: number,
) {
  const { start, end } = tagToken(value, cursor);
  const query = value.slice(start, end).trim().toLowerCase();
  if (!query) return [];
  const used = new Set(
    `${value.slice(0, start)}${value.slice(end)}`
      .split(",").map((tag) => tag.trim().toLowerCase()),
  );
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

export function completeTag(value: string, cursor: number, tag: string) {
  const { start, end } = tagToken(value, cursor);
  const before = start ? value.slice(0, start) + " " : "";
  const after = value.slice(end);
  const completion = before + tag + (after || ", ");
  return {
    value: completion,
    cursor: before.length + tag.length + (after ? 0 : 2),
  };
}
