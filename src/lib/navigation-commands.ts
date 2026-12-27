import { libraryQuery, libraryUrl } from "./library-url.ts";

export const commandPaletteEvent = "bookmarkable-command-palette";

export function openCommandPalette() {
  globalThis.dispatchEvent(new Event(commandPaletteEvent));
}

const destinations = [
  {
    label: "Read later",
    href: libraryUrl({ view: "queue" }),
    terms: "queue home",
  },
  { label: "Feeds", href: "/feeds", terms: "rss atom" },
  { label: "Library", href: libraryUrl(), terms: "bookmarks" },
  {
    label: "Starred",
    href: libraryUrl({ view: "starred" }),
    terms: "favorites",
  },
  {
    label: "Search library",
    href: `${libraryUrl()}#search`,
    terms: "find",
  },
  { label: "Trash", href: libraryUrl({ view: "trash" }), terms: "deleted" },
  {
    label: "Manage feeds",
    href: "/feeds/manage",
    terms: "folders subscriptions rss atom",
  },
  { label: "Saved searches", href: "/saved-searches", terms: "filters" },
  { label: "Capture queue", href: "/capture/queue", terms: "downloads jobs" },
  { label: "Tags", href: "/tags", terms: "labels" },
  { label: "Library health", href: "/health", terms: "links problems" },
  { label: "Import", href: "/import", terms: "upload bookmarks feeds opml" },
  {
    label: "Browser extension",
    href: "/capture/extension",
    terms: "install add-on toolbar chromium chrome helium firefox zen",
  },
  { label: "Export library", href: "/export", terms: "download opml backup" },
  {
    label: "Connecting AI",
    href: "/connecting-ai",
    terms: "mcp assistants setup permissions oauth",
  },
  { label: "Account", href: "/account", terms: "settings sessions passkeys" },
];

function navigationCommands(query: string, admin: boolean) {
  const terms = query.toLowerCase().trim().split(/\s+/u);
  const commands = admin
    ? [
        ...destinations,
        {
          label: "Admin",
          href: "/admin",
          terms: "admin invitations users members private copies blocks",
        },
        {
          label: "Contact inbox",
          href: "/admin/inbox",
          terms: "admin support messages",
        },
      ]
    : destinations;
  return commands.filter(({ label, terms: aliases }) =>
    terms.every((term) => `${label.toLowerCase()} ${aliases}`.includes(term)),
  );
}

export function paletteCommands(input: string, admin: boolean) {
  const query = libraryQuery(input);
  const commands = navigationCommands(query, admin);
  if (query) {
    commands.push({
      label: `Search library for “${query}”`,
      href: libraryUrl({ query }),
      terms: "",
    });
  }
  return commands;
}
