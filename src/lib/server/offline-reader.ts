const readerStyle = `
  :root { color-scheme: light; background: #f7f3eb; color: #282e29; }
  body { margin: 0; }
  main {
    box-sizing: border-box;
    width: min(100%, 48rem);
    margin-inline: auto;
    padding: clamp(2rem, 7vw, 5rem) clamp(1.25rem, 5vw, 3rem) 3rem;
  }
  .offline-heading { padding-bottom: 1.3rem; border-bottom: 1px solid #d9d5c8; }
  .offline-source, .offline-meta, .offline-footer, figcaption, .offline-image {
    font: 500 .875rem/1.5 system-ui, sans-serif;
    color: #525e55;
  }
  .offline-source, .offline-meta { margin: 0; }
  .offline-heading h1 {
    margin: .55rem 0 0;
    font: 400 clamp(2.4rem, 7vw, 4.1rem)/1.04 Georgia, serif;
    letter-spacing: -.035em;
    overflow-wrap: anywhere;
  }
  .offline-meta { margin-top: .7rem; }
  article {
    margin-top: 1.6rem;
    font: clamp(1.0625rem, 1.5vw + .55rem, 1.25rem)/1.7 Georgia, serif;
    overflow-wrap: anywhere;
  }
  article p { margin: 0 0 1.05em; }
  article :is(h1,h2,h3,h4,h5,h6) {
    margin: 1.5em 0 .5em;
    font-family: Georgia, serif;
    line-height: 1.2;
  }
  a { color: #305743; text-underline-offset: .18em; }
  img { display: block; max-width: 100%; height: auto; border-radius: .3rem; }
  figure { margin: 1.7rem 0; }
  figcaption { margin-top: .6rem; }
  .offline-image {
    display: block;
    padding: .85rem 1rem;
    background: #f0ebdf;
    border-radius: .3rem;
  }
  blockquote {
    margin: 1.4em 0;
    padding: .12em 0 .12em 1em;
    border-inline-start: 3px solid #a6b3a4;
    color: #3f5348;
  }
  blockquote > :last-child { margin-bottom: 0; }
  code { font: .9em/1.55 ui-monospace, monospace; }
  pre {
    margin: 1.4rem 0;
    padding: .9rem 1rem;
    border-radius: .4rem;
    overflow: auto;
    background: #eeebe1;
  }
  .offline-table { max-width: 100%; margin: 1.4rem 0; overflow: auto; }
  table { width: 100%; border-collapse: collapse; font: .875rem/1.5 system-ui, sans-serif; }
  caption { text-align: start; padding-block: .45rem; }
  th, td { padding: .5rem .65rem; border: 1px solid #d9d5c8; text-align: start; }
  th { background: #ede9dd; }
  .offline-footer { margin-top: 2rem; padding-top: 1rem; border-top: 1px solid #d9d5c8; }
  @media print {
    :root { background: white; color: black; }
    main { width: auto; padding: 0; }
    article { font-size: 11pt; }
    .offline-heading h1 { font-size: 26pt; }
    figure, blockquote, pre { break-inside: avoid; }
    pre { white-space: pre-wrap; }
  }
`;

export function decorateOfflineReader(
  head: Element,
  main: HTMLElement,
  {
    title,
    url,
    byline,
    capturedAt,
    missingImages,
  }: {
    title: string;
    url: string;
    byline?: string | null;
    capturedAt?: Date | null;
    missingImages: boolean;
  },
) {
  const document = main.ownerDocument;
  const style = document.createElement("style");
  style.textContent = readerStyle;
  head.append(style);

  const header = document.createElement("header");
  header.className = "offline-heading";
  const source = document.createElement("p");
  source.className = "offline-source";
  const link = document.createElement("a");
  link.href = url;
  link.rel = "noreferrer noopener";
  link.textContent = new URL(url).hostname;
  source.append(link);
  const heading = document.createElement("h1");
  heading.textContent = title;
  header.append(source, heading);

  if (byline || capturedAt) {
    const metadata = document.createElement("p");
    metadata.className = "offline-meta";
    if (byline) metadata.append(byline);
    if (capturedAt) {
      const time = document.createElement("time");
      time.dateTime = capturedAt.toISOString();
      time.textContent = new Intl.DateTimeFormat("en", {
        dateStyle: "medium",
        timeZone: "UTC",
      }).format(capturedAt);
      metadata.append(byline ? " · Captured " : "Captured ", time);
    }
    header.append(metadata);
  }
  main.prepend(header);

  for (const table of main.querySelectorAll("article table")) {
    const wrap = document.createElement("div");
    wrap.className = "offline-table";
    table.replaceWith(wrap);
    wrap.append(table);
  }

  const footer = document.createElement("footer");
  footer.className = "offline-footer";
  footer.append("Saved with Bookmarkable");
  if (missingImages) {
    footer.append(" · Some publisher images were unavailable.");
  }
  main.append(footer);
}
