export const themeKey = "bookmarkable-theme";

export const themeGroups = [
  {
    name: "Light",
    themes: [
      { id: "light", name: "Garden" },
      { id: "parchment", name: "Parchment" },
      { id: "porcelain", name: "Porcelain" },
    ],
  },
  {
    name: "Dark",
    themes: [
      { id: "dark", name: "Evergreen" },
      { id: "midnight", name: "Midnight" },
      { id: "ember", name: "Ember" },
    ],
  },
] as const;

const themes = themeGroups.flatMap(({ themes }) => [...themes]);
export type Theme = typeof themes[number]["id"];

export function readTheme(value: string | null | undefined): Theme {
  return themes.find(({ id }) => id === value)?.id ?? "light";
}
