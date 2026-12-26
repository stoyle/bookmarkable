export const themeKey = "bookmarkable-theme";
export const deviceAppearance = "(prefers-color-scheme: dark)";
export const deviceTheme = "slate-auto";

export const themeGroups = [
  {
    name: "Light",
    themes: [
      { id: "light", name: "Garden" },
      { id: "parchment", name: "Parchment" },
      { id: "porcelain", name: "Porcelain" },
      { id: "slate-light", name: "Slate Light" },
    ],
  },
  {
    name: "Dark",
    themes: [
      { id: "dark", name: "Evergreen" },
      { id: "midnight", name: "Midnight" },
      { id: "ember", name: "Ember" },
      { id: "slate-dark", name: "Slate Dark" },
    ],
  },
] as const;

const themes = themeGroups.flatMap(({ themes }) => [...themes]);
export type Theme = (typeof themes)[number]["id"] | typeof deviceTheme;

export function readTheme(value: string | null | undefined): Theme {
  if (value === deviceTheme) return value;
  return themes.find(({ id }) => id === value)?.id ?? "light";
}

export function applyTheme(root: HTMLElement, theme: Theme) {
  root.dataset.themePreference = theme;
  root.dataset.theme =
    theme === deviceTheme
      ? root.ownerDocument.defaultView?.matchMedia?.(deviceAppearance).matches
        ? "slate-dark"
        : "slate-light"
      : theme;
}
