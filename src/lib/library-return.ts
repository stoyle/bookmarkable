export function returnBookmark(
  opened: string,
  previous: readonly string[],
  current: readonly string[],
) {
  if (current.includes(opened)) return opened;
  const index = previous.indexOf(opened);
  return (index >= 0
    ? previous.slice(index + 1).find((id) => current.includes(id))
    : undefined) ??
    current[Math.min(Math.max(0, index), current.length - 1)];
}
