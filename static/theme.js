try {
  const theme = localStorage.getItem("bookmarkable-theme");
  if (theme) {
    // Unknown values leave the default CSS palette in place.
    document.documentElement.dataset.theme = theme;
  }
} catch {
  // The default theme is light when browser storage is unavailable.
}
