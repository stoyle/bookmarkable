try {
  if (localStorage.getItem("bookmarkable-theme") === "dark") {
    document.documentElement.dataset.theme = "dark";
  }
} catch {
  // The default theme is light when browser storage is unavailable.
}
