import { strToU8, zipSync } from "fflate";

export function extensionArchive(
  origin: string,
  browser: "chromium" | "firefox",
  icon: Uint8Array,
) {
  const manifest = {
    manifest_version: 3,
    name: "Bookmarkable",
    version: "1.0.0",
    description: `Save the current page to ${origin} and open your Bookmarks.`,
    permissions: ["activeTab"],
    action: { default_title: "Save to Bookmarkable", default_icon: "icon.png" },
    icons: { "48": "icon.png" },
    background:
      browser === "chromium"
        ? { service_worker: "background.js" }
        : { scripts: ["background.js"] },
    commands: {
      _execute_action: { suggested_key: { default: "Alt+Shift+S" } },
      "open-bookmarks": {
        suggested_key: { default: "Alt+Shift+B" },
        description: "Open Bookmarkable bookmarks",
      },
    },
  };

  // Only the instance origin is embedded. The editor uses the browser's
  // normal session and clears the fragment before saving.
  const script = `const origin = ${JSON.stringify(origin)};

function openBookmarks() {
  chrome.tabs.create({ url: origin + "/library?layout=bookmarks" });
}

chrome.commands.onCommand.addListener((command) => {
  if (command === "open-bookmarks") openBookmarks();
});

chrome.action.onClicked.addListener((tab) => {
  if (!tab.url || !/^https?:\\/\\//i.test(tab.url)) {
    openBookmarks();
    return;
  }
  const url = new URL(tab.url);
  if (url.username || url.password) {
    openBookmarks();
    return;
  }
  const params = new URLSearchParams({ url: url.href, title: (tab.title || "").slice(0, 500) });
  chrome.windows.create({
    url: origin + "/capture#" + params,
    type: "popup",
    width: 480,
    height: 530
  });
});
`;

  return zipSync(
    {
      "manifest.json": strToU8(JSON.stringify(manifest, null, 2)),
      "background.js": strToU8(script),
      "icon.png": icon,
    },
    { level: 0 },
  );
}
