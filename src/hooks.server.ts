import { building, dev } from "$app/env";
import process, { env } from "node:process";
import {
  clearInterval,
  clearTimeout,
  setInterval,
  setTimeout,
} from "node:timers";
import { purgeExpiredTrash } from "#lib/server/bookmarks.ts";
import { captureNext, captureWorkerLimit } from "#lib/server/capture.ts";
import type { Handle, HandleServerError } from "@sveltejs/kit/hooks";
import {
  accountCookieOptions,
  accountFromSession,
  authOrigin,
  developmentAccount,
  developmentRoleCookie,
  developmentRolePreview,
  developmentUserForRequest,
  expireAuthData,
  registerSetupInvite,
  sessionCookie,
  SessionLookupBusy,
} from "#lib/server/accounts.ts";
import { requirePostgres19 } from "#lib/server/db.ts";
import { withLibrary } from "#lib/server/library-db.ts";
import {
  loadPublisherDomains,
  refreshPublisherDomains,
} from "#lib/server/publisher-domains.ts";
import { expireContactMessages } from "#lib/server/contact-messages.ts";
import { deleteDueMemberAccounts } from "#lib/server/account-deletion.ts";
import { refreshOverdueFeeds } from "#lib/server/feeds.ts";
import { logServerError } from "#lib/server/server-log.ts";
import {
  appAssetPolicy,
  feedReaderAssets,
  preferredReaderAssets,
} from "#lib/server/reader-assets.ts";

const permissionsPolicy = [
  "camera=()",
  "display-capture=()",
  "geolocation=()",
  "microphone=()",
  "payment=()",
  "usb=()",
  "publickey-credentials-create=(self)",
  "publickey-credentials-get=(self)",
].join(", ");

function cleanupExpiredData() {
  void purgeExpiredTrash().catch((error) =>
    logServerError("cleanup.trash", error),
  );
  void expireAuthData().catch((error) => logServerError("cleanup.auth", error));
  void expireContactMessages().catch((error) =>
    logServerError("cleanup.contact", error),
  );
  void deleteDueMemberAccounts().catch((error) =>
    logServerError("cleanup.accounts", error),
  );
}

// Vite can reload the server module graph without disposing the old hooks.
const runtime = globalThis as typeof globalThis & {
  bookmarkableStopWorkers?: () => void;
};

export async function init() {
  if (building) return;
  if (!dev) {
    if (env.BOOKMARKABLE_DEV_USER && env.BOOKMARKABLE_DEV_USER !== "off") {
      throw new Error("Development users are unavailable in production.");
    }
    authOrigin(false);
  }
  await requirePostgres19();
  await registerSetupInvite();
  await loadPublisherDomains(!dev);
  runtime.bookmarkableStopWorkers?.();
  let stopped = false;
  let captureTimer: ReturnType<typeof setTimeout> | undefined;
  async function pollCapture() {
    const working = await captureNext();
    if (!stopped) {
      captureTimer = setTimeout(pollCapture, working ? 1000 : 5000);
      captureTimer.unref();
    }
  }
  if (captureWorkerLimit() > 0) void pollCapture();
  cleanupExpiredData();
  const feedSweep = new AbortController();
  let sweepingFeeds = false;
  async function sweepFeeds() {
    if (sweepingFeeds) return;
    sweepingFeeds = true;
    try {
      await refreshOverdueFeeds(feedSweep.signal);
    } catch (error) {
      logServerError("feeds.sweep_error", error);
    } finally {
      sweepingFeeds = false;
    }
  }
  const feedTimer = dev ? undefined : setInterval(sweepFeeds, 60 * 60_000);
  feedTimer?.unref();
  if (!dev) void sweepFeeds();
  const cleanupTimer = setInterval(cleanupExpiredData, 60_000);
  const domainRefreshTimer = setInterval(
    refreshPublisherDomains,
    8 * 60 * 60_000,
  );
  cleanupTimer.unref();
  domainRefreshTimer.unref();
  function stop() {
    process.removeListener("sveltekit:shutdown", stop);
    stopped = true;
    clearTimeout(captureTimer);
    clearInterval(cleanupTimer);
    clearInterval(domainRefreshTimer);
    clearInterval(feedTimer);
    feedSweep.abort();
    if (runtime.bookmarkableStopWorkers === stop) {
      delete runtime.bookmarkableStopWorkers;
    }
  }
  runtime.bookmarkableStopWorkers = stop;
  process.once("sveltekit:shutdown", stop);
  import.meta.hot?.dispose(stop);
}

export const handleError: HandleServerError = ({ error, event, kind }) => {
  if (
    kind === "validation" ||
    kind === "app" ||
    (kind === "framework" && error.status < 500)
  )
    return;
  logServerError("request.error", error, {
    route: event.route.id,
    kind,
    status: kind === "framework" ? error.status : undefined,
  });
};

export const handle: Handle = async ({ event, resolve }) => {
  const readingPage =
    event.request.method === "GET" || event.request.method === "HEAD";
  const contactPage = event.route.id === "/contact";
  const standalonePage =
    contactPage ||
    (readingPage &&
      (event.route.id === "/legal/[[document]]" ||
        event.route.id === "/share/[token]"));
  const mcpEndpoint = [
    "/mcp",
    "/oauth/token",
    "/oauth/register",
    "/.well-known/oauth-authorization-server",
    "/.well-known/oauth-protected-resource/mcp",
  ].includes(event.route.id ?? "");
  let account: App.Locals["account"];
  if (!standalonePage && !mcpEndpoint) {
    let session: Awaited<ReturnType<typeof accountFromSession>>;
    try {
      session = await accountFromSession(
        event.cookies.get(
          sessionCookie(accountCookieOptions(dev, event.url).secure),
        ),
      );
    } catch (error) {
      if (!(error instanceof SessionLookupBusy)) throw error;
      return new Response("Bookmarkable is busy. Try again shortly.", {
        status: 503,
        headers: { "Cache-Control": "private, no-store", "Retry-After": "1" },
      });
    }
    const selection = developmentUserForRequest(
      dev,
      event.url,
      env.BOOKMARKABLE_DEV_USER,
    );
    account =
      session ?? (selection ? await developmentAccount(selection) : undefined);
    if (!session && account) {
      const role = developmentRolePreview(
        selection,
        account,
        event.cookies.get(developmentRoleCookie),
      );
      if (role) {
        event.locals.developmentRole = role;
        account = { ...account, role };
      }
    }
  }
  event.locals.account = account;
  const path = event.url.pathname;
  const publicPage =
    mcpEndpoint ||
    standalonePage ||
    path === "/login" ||
    path === "/auth" ||
    (path === "/capture" && event.request.method === "GET");
  let response: Response;
  if (account) {
    response = await withLibrary(account.id, () => resolve(event));
  } else if (publicPage) {
    response = await resolve(event);
  } else if (
    event.request.method === "GET" &&
    event.request.headers.get("accept")?.includes("text/html")
  ) {
    const next = new URLSearchParams({ next: path + event.url.search });
    response = new Response(null, {
      status: 303,
      headers: { Location: `/login?${next}` },
    });
  } else {
    response = Response.json(
      { error: "Sign in to Bookmarkable." },
      {
        status: 401,
      },
    );
  }
  const originalSnapshot =
    event.route.id === "/read/[id]/original" ||
    event.route.id === "/feeds/read/[id]/original";
  const appDocument =
    !originalSnapshot &&
    response.headers.get("content-type")?.startsWith("text/html");
  // Native POST forms need a real Origin for SvelteKit's CSRF check.
  response.headers.set(
    "Referrer-Policy",
    appDocument &&
      event.route.id !== "/oauth/authorize" &&
      (!standalonePage || contactPage)
      ? "same-origin"
      : "no-referrer",
  );
  response.headers.set("Permissions-Policy", permissionsPolicy);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("X-DNS-Prefetch-Control", "off");
  const cachedReaderResource =
    originalSnapshot ||
    event.route.id === "/read/[id]/image/[index]" ||
    event.route.id === "/thumbnail/[id]" ||
    event.route.id === "/feeds/icon/[id]" ||
    event.route.id === "/feeds/thumbnail/[id]";
  if (!cachedReaderResource || !response.headers.has("Cache-Control")) {
    response.headers.set("Cache-Control", "private, no-store");
  }
  if (appDocument) {
    const policy = appAssetPolicy(
      standalonePage
        ? "private"
        : event.route.id === "/feeds/read/[id]"
          ? feedReaderAssets(event.url, event.cookies)
          : preferredReaderAssets(event.cookies),
    );
    if (policy) response.headers.append("Content-Security-Policy", policy);
  }
  return response;
};
