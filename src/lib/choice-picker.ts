export interface Choice<Value extends string> {
  value: Value;
  label: string;
  iconSrc?: string;
}

export function searchChoices<Value extends string>(
  options: readonly Choice<Value>[],
  value: Value,
  query: string,
) {
  const selected = options.find((option) => option.value === value) ??
    options[0];
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? options.filter(({ label }) => label.toLowerCase().includes(needle))
    : options;
  const hiddenSelection = selected && !matches.includes(selected)
    ? selected
    : undefined;
  return { selected, matches, hiddenSelection };
}
