export interface Choice<Value extends string> {
  value: Value;
  label: string;
  iconSrc?: string;
  searchText?: string;
}

export function searchChoices<Value extends string>(
  options: readonly Choice<Value>[],
  value: Value,
  query: string,
  page = 0,
  pageSize = options.length || 1,
) {
  const selected =
    options.find((option) => option.value === value) ?? options[0];
  const needle = query.trim().toLowerCase();
  const filtered = needle
    ? options.filter(
        ({ label, searchText }) =>
          label.toLowerCase().includes(needle) ||
          searchText?.toLowerCase().includes(needle),
      )
    : options;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const offset = currentPage * pageSize;
  const matches =
    pageCount > 1 ? filtered.slice(offset, offset + pageSize) : filtered;
  const hiddenSelection =
    selected && !matches.includes(selected) ? selected : undefined;
  return {
    selected,
    matches,
    hiddenSelection,
    currentPage,
    pageCount,
    offset,
    total: filtered.length,
  };
}
