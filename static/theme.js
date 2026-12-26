try {
  const theme = localStorage.getItem("bookmarkable-theme");
  if (theme) {
    // Unknown values leave the default CSS palette in place.
    const { dataset } = document.documentElement;
    dataset.themePreference = theme;
    dataset.theme =
      theme === "slate-auto"
        ? globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches
          ? "slate-dark"
          : "slate-light"
        : theme;
  }
} catch {
  // The default theme is light when browser storage is unavailable.
}
