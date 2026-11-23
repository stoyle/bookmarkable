export const bookPages =
  "M16 32Q16 30 19 29.5C31 26 48 33 48.5 40V72C41 65 28 63 19 66.8Q16 67.8 16 64.5Z " +
  "M50.5 40C51 33 69 26 81 29.5Q84 30 84 32V64.5Q84 67.8 81 66.8C71 63 59 65 50.5 72Z";

export const bookRibbon =
  "M53.2 35.5Q56.3 32.1 61.2 30.6V50L57.2 46.8L53.2 50Z";

export function brandFavicon(tile: string, pages: string, ribbon: string) {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="22" fill="${tile}"/><path d="${bookPages}" fill="${pages}"/><path d="${bookRibbon}" fill="${ribbon}"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
