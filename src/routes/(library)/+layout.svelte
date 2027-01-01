<script lang="ts">
import { afterNavigate, beforeNavigate, onNavigate } from "$app/navigation";
import { page } from "$app/state";
import { onMount, tick } from "svelte";
import Icon from "#lib/Icon.svelte";
import BrandMark from "#lib/BrandMark.svelte";
import { openCommandPalette } from "#lib/navigation-commands.ts";
import ThemePicker from "#lib/ThemePicker.svelte";
import { libraryDestination, libraryUrl, readLibraryFilters } from "#lib/library-url.ts";
import { captureBookmarklet } from "#lib/capture-link.ts";
import { formatDeploymentTime } from "#lib/deployment-time.ts";
import {
  changesPrimaryTab,
  primaryTabPositionKey,
  tabWindowHref,
} from "#lib/library-tab-transition.ts";
import { mobileNavigationMotion, transitionNavigation } from "#lib/navigation-transition.ts";
import type { LayoutProps } from "./$types";

let { children, data }: LayoutProps = $props();
let filters = $derived(readLibraryFilters(page.url));
const feedBadgeLabel = $derived.by(() => {
  const badge = data.unreadFeeds;
  if (!badge) return;
  const unread = `${badge.count} unread feed ${badge.count === 1 ? "item" : "items"}`;
  return badge.elsewhere ? `All caught up here. ${unread} elsewhere.` : unread;
});
let activeDestination = $derived(libraryDestination(page.url));
let libraryPage = $derived(activeDestination !== "feeds" && activeDestination !== "more");
let sidebarCollapsed = $state(false);
let mobileMenuOpen = $state(false);
let mobileWindows = $state<Record<string, URL>>({});
let mobileMenu: HTMLDivElement;
let mobileMenuToggle: HTMLButtonElement;
let deploymentTimeZone = $state("UTC");

onMount(() => {
  deploymentTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  try {
    sidebarCollapsed = localStorage.getItem("bookmarkable-sidebar") === "collapsed";
  } catch {
    // The sidebar can still be toggled when storage is unavailable.
  }
  const mobile = matchMedia("(max-width: 700px)");
  const closeOnDesktop = () => {
    if (!mobile.matches) {
      mobileMenuOpen = false;
      mobileWindows = {};
    }
  };
  mobile.addEventListener("change", closeOnDesktop);
  return () => mobile.removeEventListener("change", closeOnDesktop);
});

function toggleSidebar() {
  sidebarCollapsed = !sidebarCollapsed;
  try {
    localStorage.setItem("bookmarkable-sidebar", sidebarCollapsed ? "collapsed" : "expanded");
  } catch {
    // The chosen state still applies to the current page.
  }
}

const navigation = [
  { view: "queue", label: "Read later", icon: "clock" },
  { view: "feeds", label: "Feeds", icon: "rss" },
  { view: "library", label: "Library", icon: "book" },
  { view: "starred", label: "Starred", icon: "star" },
  { view: "trash", label: "Trash", icon: "trash" },
] as const;

async function toggleMobileMenu() {
  mobileMenuOpen = !mobileMenuOpen;
  if (!mobileMenuOpen) return;
  await tick();
  if (mobileMenuOpen) mobileMenu.querySelector<HTMLElement>("a")?.focus();
}

const sidebarGroups = [
  {
    label: "Library tools",
    items: [
      { href: "/saved-searches", label: "Saved searches", icon: "search" },
      { href: "/tags", label: "Tags", icon: "tag" },
      { href: "/health", label: "Library health", icon: "health" },
      { href: "/import", label: "Import", icon: "upload" },
      { href: "/export", label: "Export library", icon: "download" },
      { href: "/capture/extension", label: "Browser extension", icon: "extension" },
      { href: "/capture/iphone", label: "Save from iPhone", icon: "phone" },
      { href: "/connecting-ai", label: "Connecting AI", icon: "bot" },
    ],
  },
  {
    label: "About Bookmarkable",
    items: [
      { href: "/about/how-it-works", label: "How this works", icon: "info" },
      {
        href: "/about/comparison",
        label: "How this compares",
        icon: "compare",
      },
    ],
  },
] as const;

let bookmarklet = $derived(captureBookmarklet(page.url.origin));
let newTabBookmarklet = $derived(captureBookmarklet(page.url.origin, "new-tab"));

beforeNavigate(({ from, to }) => {
  if (!from || !changesPrimaryTab(from.url, to?.url) || !matchMedia("(max-width: 700px)").matches)
    return;
  const key = primaryTabPositionKey(from.url);
  if (!key) return;
  mobileWindows[key.tab] = from.url;
  try {
    sessionStorage.setItem(
      `bookmarkable.tab-position.${key.tab}`,
      JSON.stringify({ path: key.path, top: window.scrollY }),
    );
  } catch {
    // Navigation also works without session storage.
  }
});

afterNavigate(({ from, to, type }) => {
  mobileMenuOpen = false;
  const previous =
    from?.url ?? (type === "enter" ? (URL.parse(document.referrer) ?? undefined) : undefined);
  if (
    type === "popstate" ||
    !to ||
    !changesPrimaryTab(previous, to.url) ||
    !matchMedia("(max-width: 700px)").matches
  )
    return;
  const key = primaryTabPositionKey(to.url);
  if (!key) return;
  try {
    const saved = JSON.parse(
      sessionStorage.getItem(`bookmarkable.tab-position.${key.tab}`) ?? "null",
    );
    if (saved?.path === key.path && Number.isFinite(saved.top)) {
      window.scrollTo({ top: saved.top, behavior: "instant" });
    }
  } catch {
    // Use the default scroll position when there is no stored position.
  }
});

onNavigate(({ from, to, complete }) => {
  if (
    document.startViewTransition &&
    matchMedia(mobileNavigationMotion).matches &&
    changesPrimaryTab(from?.url, to?.url)
  ) {
    return transitionNavigation(document.startViewTransition.bind(document), complete);
  }
});

function dismissMenu(event: PointerEvent) {
  if (
    mobileMenuOpen &&
    !event.composedPath().includes(mobileMenu) &&
    !event.composedPath().includes(mobileMenuToggle)
  ) {
    mobileMenuOpen = false;
  }
}

function closeMenuOnEscape(event: KeyboardEvent) {
  if (
    event.key === "Escape" &&
    !event.defaultPrevented &&
    mobileMenuOpen &&
    !document.querySelector("dialog[open]")
  ) {
    event.preventDefault();
    mobileMenuOpen = false;
    mobileMenuToggle.focus();
  }
}
</script>

<svelte:document onpointerdown={dismissMenu} onkeydown={closeMenuOnEscape} />

<a class="skip-link" href="#main-content">Skip to content</a>
<div class={["app-shell", { "sidebar-collapsed": sidebarCollapsed }]}>
  <aside class="sidebar">
    <div class="sidebar-heading">
      <a class="brand" href="/" title="Bookmarkable">
        <BrandMark />
        <span class={["brand-name", { "desktop-sidebar-label-hidden": sidebarCollapsed }]}
          >Bookmarkable</span
        >
      </a>
      {#if page.url.pathname !== "/onboarding"}
        <button
          type="button"
          class="button icon-only sidebar-palette"
          aria-label="Open command palette"
          title="Go to (⌘K or Ctrl+K)"
          aria-keyshortcuts="Meta+K Control+K"
          onclick={openCommandPalette}>
          <Icon name="search" size={17} />
        </button>
      {/if}
      <button
        type="button"
        class="button icon-only sidebar-toggle"
        aria-expanded={!sidebarCollapsed}
        aria-controls="library-navigation"
        aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        onclick={toggleSidebar}>
        <Icon name="sidebar" size={17} />
      </button>
    </div>

    <div class="sidebar-navigation">
      <nav id="library-navigation" aria-label="Main navigation" class="nav">
        {#each navigation as item (item.view)}
          {@render destination(item, item.view === "trash")}
        {/each}
        <button
          type="button"
          class={[
            "mobile-menu-toggle",
            {
              active:
                mobileMenuOpen || activeDestination === "trash" || activeDestination === "more",
            },
          ]}
          bind:this={mobileMenuToggle}
          aria-expanded={mobileMenuOpen}
          aria-controls="sidebar-secondary"
          onclick={toggleMobileMenu}>
          <Icon name={mobileMenuOpen ? "close" : "more"} size={17} />
          <span>More</span>
        </button>
      </nav>

      <div
        id="sidebar-secondary"
        class={["sidebar-secondary", { "mobile-open": mobileMenuOpen }]}
        bind:this={mobileMenu}>
        <nav class="nav sidebar-group mobile-library-secondary" aria-label="More library views">
          {#each navigation.filter(({ view }) => view === "trash") as item (item.view)}
            {@render destination(item)}
          {/each}
        </nav>
        {#each sidebarGroups as group (group.label)}
          <nav class="nav sidebar-group" aria-label={group.label}>
            {#each group.items as item (item.href)}
              <a
                href={item.href}
                class={{ active: page.url.pathname === item.href }}
                aria-current={page.url.pathname === item.href ? "page" : undefined}
                title={sidebarCollapsed ? item.label : undefined}
                data-sveltekit-preload-data={item.href === "/export" ? "tap" : undefined}>
                <Icon name={item.icon} size={17} />
                <span class={{ "desktop-sidebar-label-hidden": sidebarCollapsed }}
                  >{item.label}</span
                >
              </a>
            {/each}
          </nav>
        {/each}

        <div class="sidebar-group sidebar-actions">
          <details class="bookmarklet">
            <summary><Icon name="link" size={17} /> Browser bookmarklet</summary>
            <p>
              Drag this link to your bookmarks bar. Click it to save the page immediately, then edit
              the title, tags or Read later status. Select text first to save a passage, too.
            </p>
            <a class="button quiet" href={bookmarklet} onclick={(event) => event.preventDefault()}>
              <Icon name="bookmark" size={15} /> Save to Bookmarkable
            </a>
            <p>
              If the first bookmarklet doesn’t work, drag this one to your bookmarks bar. It saves
              the page in a new tab.
            </p>
            <a
              class="button quiet"
              href={newTabBookmarklet}
              onclick={(event) => event.preventDefault()}>
              <Icon name="bookmark" size={15} /> Save in a new tab
            </a>
          </details>
        </div>
        <div class="sidebar-appearance">
          <nav class="nav" aria-label="Account">
            <a
              href="/account"
              class={{ active: page.url.pathname === "/account" }}
              aria-current={page.url.pathname === "/account" ? "page" : undefined}
              title={sidebarCollapsed ? "Account" : undefined}>
              <Icon name="account" size={17} />
              <span class={{ "desktop-sidebar-label-hidden": sidebarCollapsed }}>Account</span>
            </a>
            {#if data.isAdmin}
              <a
                href="/admin"
                class={{ active: page.url.pathname === "/admin" }}
                aria-current={page.url.pathname === "/admin" ? "page" : undefined}
                title={sidebarCollapsed ? "Admin" : undefined}>
                <Icon name="invite" size={17} />
                <span class={{ "desktop-sidebar-label-hidden": sidebarCollapsed }}>Admin</span>
              </a>
              <a
                href="/admin/inbox"
                class={{ active: page.url.pathname === "/admin/inbox" }}
                aria-current={page.url.pathname === "/admin/inbox" ? "page" : undefined}
                title={sidebarCollapsed ? "Contact inbox" : undefined}>
                <Icon name="note" size={17} />
                <span class={{ "desktop-sidebar-label-hidden": sidebarCollapsed }}
                  >Contact inbox</span
                >
                {#if data.unreadContacts}
                  <span class="unread-badge" title={`${data.unreadContacts} unread messages`}
                    >{data.unreadContacts}</span
                  >
                {/if}
              </a>
            {/if}
          </nav>
          <ThemePicker compact={sidebarCollapsed} />
        </div>
        {#if data.deployment?.deployedAt || data.deployment?.revision}
          <div class="sidebar-deployment">
            {#if data.deployment.deployedAt}
              <div>
                Deployed
                <time datetime={data.deployment.deployedAt} title={data.deployment.deployedAt}
                  >{formatDeploymentTime(data.deployment.deployedAt, deploymentTimeZone)}</time
                >
              </div>
            {/if}
            {#if data.deployment.revision}
              <div>
                Git
                <code title={data.deployment.revision}
                  >{data.deployment.revision.slice(0, 12)}</code
                >
              </div>
            {/if}
          </div>
        {/if}
      </div>
    </div>
  </aside>

  <div class="app-content" id="main-content" tabindex="-1">
    {@render children()}
  </div>
</div>

{#snippet destination(item: (typeof navigation)[number], desktopOnly = false)}
  {const active = $derived(item.view === activeDestination)}
  <a
    class={{ active, "desktop-library-link": desktopOnly }}
    aria-current={active ? "page" : undefined}
    title={item.view === "feeds" && feedBadgeLabel
      ? `Feeds · ${feedBadgeLabel}`
      : sidebarCollapsed
        ? item.label
        : undefined}
    href={tabWindowHref(
      item.view === "feeds"
        ? "/feeds"
        : libraryUrl(
            libraryPage && (item.view === "library" || item.view === "queue")
              ? { ...filters, view: item.view, page: 1 }
              : { view: item.view },
          ),
      active ? undefined : mobileWindows[item.view],
    )}>
    <Icon name={item.icon} size={17} />
    <span class={{ "desktop-sidebar-label-hidden": sidebarCollapsed }}>{item.label}</span>
    {#if item.view === "queue"}
      <span class={["unread-badge", { "empty-unread-badge": !data.unread }]}>
        <span class="desktop-unread-count" aria-hidden="true">{data.unread}</span>
        <span class="mobile-unread-count" aria-hidden="true"
          >{data.unread > 99 ? "99+" : data.unread}</span
        >
        <span class="visually-hidden">{data.unread} unread</span>
      </span>
    {:else if item.view === "feeds" && data.unreadFeeds}
      <span class={["unread-badge", { elsewhere: data.unreadFeeds.elsewhere }]} aria-hidden="true">
        {#if !data.unreadFeeds.elsewhere}
          {data.unreadFeeds.count > 99 ? "99+" : data.unreadFeeds.count}
        {/if}
      </span>
      <span class="visually-hidden">{feedBadgeLabel}</span>
    {/if}
  </a>
{/snippet}
