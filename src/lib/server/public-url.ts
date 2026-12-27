import type { LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import { Buffer } from "node:buffer";
import { addAbortListener } from "node:events";
import { type Readable, Transform, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createBrotliDecompress, createGunzip } from "node:zlib";
import ipaddr from "ipaddr.js";
import { archiveBlockCode } from "../publisher-capture-notice.ts";
import { archiveDirectiveInHeaders } from "./archive-directives.ts";
import { crawlerName, parseRobots } from "./robots.ts";
import {
  type PublisherDomainPolicy,
  publisherDomainPolicy,
} from "./publisher-domains.ts";
import {
  cacheControlDirectives,
  cachePublisherAsset,
  type PublisherCache,
  publisherCache,
  publisherExpiry,
} from "./publisher-cache.ts";

const redirectStatuses = new Set([301, 302, 303, 307, 308]);

export class PublicDownloadError extends Error {
  readonly code: string;
  readonly hostname?: string;
  readonly verificationRequired: boolean;

  constructor(
    code: string,
    message: string,
    hostname?: string,
    verificationRequired = false,
  ) {
    super(message);
    this.code = code;
    this.hostname = hostname;
    this.verificationRequired = verificationRequired;
  }
}

export function isPublicAddress(input: string) {
  const address = ipaddr.parse(input);
  if (address.range() !== "unicast") return false;
  return (
    address.kind() === "ipv4" ||
    (address as ipaddr.IPv6).match(ipaddr.IPv6.parse("2000::"), 3)
  );
}

function requestPublicUrl(
  url: URL,
  address: string,
  signal: AbortSignal,
  accept: string,
  acceptEncoding: string,
  conditional: Record<string, string>,
) {
  const request = url.protocol === "https:" ? https.request : http.request;
  return new Promise<IncomingMessage>((resolve, reject) => {
    const outgoing = request(
      {
        protocol: url.protocol,
        // Connect to the exact IP we validated. Host and TLS still identify the original site.
        hostname: address,
        port: url.port || undefined,
        servername: url.hostname.replace(/^\[|\]$/g, ""),
        path: url.pathname + url.search,
        agent: false,
        signal,
        headers: {
          ...conditional,
          host: url.host,
          accept,
          "accept-encoding": acceptEncoding,
          "user-agent": `${crawlerName}/0.1`,
        },
      },
      resolve,
    );
    outgoing.on("error", reject);
    outgoing.end();
  });
}

type Download = {
  accept: string;
  acceptEncoding?: string;
  acceptsType: (type: string) => boolean;
  maxBytes: number;
  timeoutMs: number;
  asset?: boolean;
  robotsFile?: boolean;
  article?: "capture" | "live";
  validators?: {
    url: string;
    etag: string | null;
    lastModified: string | null;
  };
};

async function downloadPublicUrl(
  input: string,
  {
    accept,
    acceptEncoding = "identity",
    acceptsType,
    maxBytes,
    timeoutMs,
    asset = false,
    robotsFile = false,
    article,
    validators,
  }: Download,
  signal?: AbortSignal,
  policy = publisherDomainPolicy(),
) {
  if (!policy.fetchAllowed) {
    throw new PublicDownloadError(
      "threat_feed_unavailable",
      "Publisher downloads are paused until the threat list is available.",
    );
  }
  const timeout = AbortSignal.timeout(timeoutMs);
  signal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let url = new URL(input);

  for (let redirects = 0; redirects <= (robotsFile ? 5 : 4); redirects += 1) {
    signal.throwIfAborted();
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.port
    ) {
      throw new PublicDownloadError(
        "unsupported_address",
        "Unsupported article address.",
      );
    }
    const hostname = url.hostname.replace(/^\[|\]$/g, "");
    const block = policy.block(hostname, asset);
    if (block) {
      throw new PublicDownloadError(
        block,
        "Publisher domain blocked.",
        hostname,
      );
    }
    const aborted = Promise.withResolvers<never>();
    const listener = addAbortListener(signal, () =>
      aborted.reject(signal.reason),
    );
    let addresses: LookupAddress[];
    try {
      addresses = await Promise.race([
        lookup(hostname, { all: true }),
        aborted.promise,
      ]);
    } finally {
      listener[Symbol.dispose]();
    }
    if (
      !addresses.length ||
      addresses.some(({ address }) => !isPublicAddress(address))
    ) {
      throw new PublicDownloadError(
        "nonpublic_address",
        "Article address is not public.",
      );
    }
    const [{ address }] = addresses.sort(
      (left, right) => left.family - right.family,
    );
    if (!robotsFile && (url.pathname !== "/robots.txt" || url.search)) {
      await requireRobotsPermission(url, signal, policy);
    }
    signal.throwIfAborted();
    const conditional: Record<string, string> = {};
    if (validators?.url === url.href) {
      if (validators.etag) conditional["if-none-match"] = validators.etag;
      if (validators.lastModified) {
        conditional["if-modified-since"] = validators.lastModified;
      }
    }
    const response = await requestPublicUrl(
      url,
      address,
      signal,
      accept,
      acceptEncoding,
      conditional,
    );
    const status = response.statusCode ?? 0;
    const location = response.headers.location;

    if (location && redirectStatuses.has(status)) {
      response.destroy();
      url = new URL(location, url);
      continue;
    }

    const contentType = response.headers["content-type"] || "";
    if (status === 304 && Object.keys(conditional).length) {
      response.destroy();
      return {
        source: Buffer.alloc(0),
        url: url.href,
        contentType,
        encoding: "identity",
        transferredBytes: 0,
        headers: response.headers,
        notModified: true,
      };
    }
    const verificationRequired =
      response.headers["cf-mitigated"] === "challenge";
    if (
      verificationRequired ||
      status !== 200 ||
      !acceptsType(contentType) ||
      Number(response.headers["content-length"]) > maxBytes
    ) {
      response.destroy();
      throw new PublicDownloadError(
        status !== 200
          ? `http_${status}`
          : verificationRequired
            ? "publisher_verification"
            : !acceptsType(contentType)
              ? "unsupported_content"
              : "content_too_large",
        "The site did not return supported content.",
        undefined,
        verificationRequired,
      );
    }

    const directive = article && archiveDirectiveInHeaders(response.rawHeaders);
    const archiveRestriction = directive
      ? archiveBlockCode("header", directive)
      : undefined;
    if (article === "capture" && archiveRestriction) {
      response.destroy();
      throw new PublicDownloadError(
        archiveRestriction,
        "The publisher asks reading services not to save this page.",
        hostname,
      );
    }
    if (
      article &&
      cacheControlDirectives(response.headers).has("no-transform")
    ) {
      response.destroy();
      throw new PublicDownloadError(
        "publisher_no_transform",
        "The publisher asks services to display this page in its original form.",
        hostname,
      );
    }

    const encoding = (response.headers["content-encoding"] ?? "identity")
      .trim()
      .toLowerCase();
    const { source, transferredBytes } = await readResponseBody(
      response,
      encoding,
      maxBytes,
      signal,
    );
    return {
      source,
      url: url.href,
      contentType,
      encoding,
      transferredBytes,
      headers: response.headers,
      archiveRestriction,
      notModified: false,
    };
  }

  throw new PublicDownloadError(
    "too_many_redirects",
    "Too many article redirects.",
  );
}

type RobotsRules = ReturnType<typeof parseRobots> | "unavailable";
const robotsCache = new Map<
  string,
  { rules: Promise<RobotsRules>; expiresAt: number }
>();

async function requireRobotsPermission(
  url: URL,
  signal: AbortSignal,
  policy: PublisherDomainPolicy,
) {
  const key = `${policy.key}:${url.origin}`;
  let entry = robotsCache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    robotsCache.delete(key);
    if (robotsCache.size >= 256) {
      const oldest = robotsCache.keys().next();
      if (!oldest.done) robotsCache.delete(oldest.value);
    }
    const rules = downloadPublicUrl(
      new URL("/robots.txt", url.origin).href,
      {
        accept: "text/plain,*/*;q=0.1",
        acceptEncoding: "br, gzip",
        acceptsType: () => true,
        maxBytes: 512 * 1024,
        timeoutMs: 4_000,
        robotsFile: true,
      },
      undefined,
      policy,
    )
      .then(({ source, headers }) => {
        cached.expiresAt = publisherExpiry(
          publisherCache(headers),
          cached.expiresAt,
        );
        const text = source.toString("utf8");
        // A homepage fallback can contain text that looks like directives.
        if (/^\s*(?:<!doctype\s+html[\s>]|<html[\s>])/i.test(text)) {
          return () => true;
        }
        return parseRobots(text);
      })
      .catch((error) =>
        error instanceof PublicDownloadError &&
        ["http_404", "http_410"].includes(error.code) &&
        !error.verificationRequired
          ? () => true
          : ("unavailable" as const),
      );
    entry = { rules, expiresAt: Date.now() + 15 * 60_000 };
    const cached = entry;
    robotsCache.set(key, cached);
    void rules.then((result) => {
      if (result === "unavailable") cached.expiresAt = Date.now() + 30_000;
    });
  }
  const aborted = Promise.withResolvers<never>();
  const listener = addAbortListener(signal, () =>
    aborted.reject(signal.reason),
  );
  try {
    const rules = await Promise.race([entry.rules, aborted.promise]);
    signal.throwIfAborted();
    if (rules === "unavailable") {
      throw new PublicDownloadError(
        "robots_unavailable",
        "The publisher's robots.txt could not be checked.",
        url.hostname,
      );
    }
    if (!rules(url)) {
      throw new PublicDownloadError(
        "robots_disallowed",
        "The publisher blocks this URL in robots.txt.",
        url.hostname,
      );
    }
  } finally {
    listener[Symbol.dispose]();
  }
}

export async function readResponseBody(
  body: Readable,
  encoding: string,
  maxBytes: number,
  signal?: AbortSignal,
) {
  const decoder =
    encoding === "gzip"
      ? createGunzip()
      : encoding === "br"
        ? createBrotliDecompress()
        : undefined;
  if (!decoder && encoding !== "identity") {
    body.destroy();
    throw new PublicDownloadError(
      "unsupported_encoding",
      "The site returned an unsupported content encoding.",
    );
  }

  function sizeError() {
    return new PublicDownloadError(
      "content_too_large",
      "Content exceeds the download limit.",
    );
  }

  let transferredBytes = 0;
  let decodedBytes = 0;
  const parts: Buffer[] = [];
  const collect = new Writable({
    write(chunk: Buffer, _encoding, done) {
      decodedBytes += chunk.byteLength;
      if (decodedBytes > maxBytes) return done(sizeError());
      parts.push(chunk);
      done();
    },
  });

  if (decoder) {
    const trackTransfer = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        transferredBytes += chunk.byteLength;
        if (transferredBytes > maxBytes) return done(sizeError());
        done(null, chunk);
      },
    });
    await pipeline(body, trackTransfer, decoder, collect, { signal });
  } else {
    await pipeline(body, collect, { signal });
    transferredBytes = decodedBytes;
  }
  return { source: Buffer.concat(parts, decodedBytes), transferredBytes };
}

export function fetchPublicPage(
  input: string,
  signal?: AbortSignal,
  policy?: PublisherDomainPolicy,
) {
  return fetchArticlePage(input, "capture", signal, policy);
}

export function fetchYouTubeOEmbed(
  videoId: string,
  hostname: string,
  signal?: AbortSignal,
) {
  const policy = publisherDomainPolicy();
  const block = policy.block(hostname, false);
  if (block) {
    throw new PublicDownloadError(block, "Publisher domain blocked.", hostname);
  }

  const video = new URL("https://www.youtube.com/watch");
  video.searchParams.set("v", videoId);
  const endpoint = new URL("https://www.youtube.com/oembed");
  endpoint.searchParams.set("url", video.href);
  endpoint.searchParams.set("format", "json");
  return downloadPublicUrl(
    endpoint.href,
    {
      accept: "application/json",
      acceptEncoding: "br, gzip",
      acceptsType: (type) => /^application\/json(?:\s*;|$)/i.test(type),
      maxBytes: 32 * 1024,
      timeoutMs: 6_000,
      article: "capture",
    },
    signal,
    policy,
  );
}

export function fetchLivePublicPage(
  input: string,
  signal?: AbortSignal,
  formats: "html" | "text" = "text",
) {
  return fetchArticlePage(input, "live", signal, undefined, formats);
}

export const maxArticleBytes = 3 * 1024 * 1024;

export function fetchPublicReadingCopy(
  input: string,
  article: "capture" | "live",
  signal?: AbortSignal,
) {
  return fetchArticlePage(input, article, signal, undefined, "text-and-pdf");
}

function fetchArticlePage(
  input: string,
  article: "capture" | "live",
  signal?: AbortSignal,
  policy?: PublisherDomainPolicy,
  formats: "html" | "text" | "text-and-pdf" = "text",
) {
  return downloadPublicUrl(
    input,
    {
      accept:
        "text/html,application/xhtml+xml" +
        (formats === "html" ? "" : ",text/plain,text/markdown") +
        (formats === "text-and-pdf" ? ",application/pdf" : ""),
      acceptEncoding: "br, gzip",
      acceptsType: (type) =>
        /^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(type) ||
        (formats !== "html" && textArticleFormat(type) !== null) ||
        (formats === "text-and-pdf" && isPdfContentType(type)),
      maxBytes: maxArticleBytes,
      timeoutMs: 12_000,
      article,
    },
    signal,
    policy,
  );
}

export function fetchPublicFeed(
  input: string,
  validators: Download["validators"],
  signal: AbortSignal,
  discover = false,
) {
  return downloadPublicUrl(
    input,
    {
      accept: discover
        ? "application/atom+xml,application/rss+xml,application/xml,text/xml,text/html;q=0.8,*/*;q=0.1"
        : "application/atom+xml,application/rss+xml,application/xml,text/xml,*/*;q=0.1",
      acceptEncoding: "br, gzip",
      acceptsType: (header) =>
        (discover &&
          ["text/html", "application/xhtml+xml"].includes(mimeType(header))) ||
        /^(?:application\/(?:atom\+xml|rss\+xml|rdf\+xml|xml|octet-stream)|text\/(?:xml|plain))$/.test(
          mimeType(header),
        ),
      maxBytes: 1024 * 1024,
      timeoutMs: 8000,
      validators,
    },
    signal,
  );
}

const rasterTypes = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/x-icon",
  "image/vnd.microsoft.icon",
];

function mimeType(header: string) {
  return header.split(";")[0].trim().toLowerCase();
}

export function isPdfContentType(header: string) {
  return mimeType(header) === "application/pdf";
}

export function textArticleFormat(header: string, url?: string) {
  const type = mimeType(header);
  if (type === "text/markdown") return "markdown";
  if (type !== "text/plain") return null;
  return url && /\.(?:md|markdown)$/i.test(new URL(url).pathname)
    ? "markdown"
    : "plain";
}

export function matchesRasterType(source: Uint8Array, type: string) {
  const bytes = Buffer.from(
    source.buffer,
    source.byteOffset,
    source.byteLength,
  );
  switch (type) {
    case "image/x-icon":
    case "image/vnd.microsoft.icon": {
      if (bytes.length < 22 || bytes.readUInt32LE(0) !== 65536) return false;
      const count = bytes.readUInt16LE(4);
      const end = 6 + 16 * count;
      if (!count || end > bytes.length) return false;
      for (let i = 6; i < end; i += 16) {
        const offset = bytes.readUInt32LE(i + 12);
        const length = bytes.readUInt32LE(i + 8);
        if (offset < end || length < 8 || offset + length > bytes.length)
          return false;
      }
      return true;
    }
    case "image/jpeg":
      return bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    case "image/png":
      return bytes
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    case "image/gif":
      return /^GIF8[79]a$/.test(bytes.toString("latin1", 0, 6));
    case "image/webp":
      return (
        bytes.toString("latin1", 0, 4) === "RIFF" &&
        bytes.toString("latin1", 8, 12) === "WEBP"
      );
    case "image/avif":
      return (
        bytes.toString("latin1", 4, 8) === "ftyp" &&
        /^(avif|avis)$/.test(bytes.toString("latin1", 8, 12))
      );
    default:
      return false;
  }
}

export async function fetchPublicRaster(
  input: string,
  maxBytes: number,
  signal?: AbortSignal,
  policy?: PublisherDomainPolicy,
): Promise<{ source: Buffer; type: string; cache?: PublisherCache }> {
  const { source, contentType, headers } = await downloadPublicUrl(
    input,
    {
      accept: rasterTypes.join(","),
      acceptsType: (type) => rasterTypes.includes(mimeType(type)),
      maxBytes,
      timeoutMs: 4500,
      asset: true,
    },
    signal,
    policy,
  );
  const type = mimeType(contentType);
  if (!matchesRasterType(source, type)) {
    throw new Error("Invalid raster image.");
  }
  return { source, type, cache: publisherCache(headers) };
}

export async function fetchPublicStylesheet(
  input: string,
  signal?: AbortSignal,
  policy?: PublisherDomainPolicy,
): Promise<{ css: string; url: string; cache?: PublisherCache }> {
  const { source, url, headers } = await downloadPublicUrl(
    input,
    {
      accept: "text/css",
      acceptEncoding: "br, gzip",
      acceptsType: (type) => mimeType(type) === "text/css",
      maxBytes: 256 * 1024,
      timeoutMs: 4500,
      asset: true,
    },
    signal,
    policy,
  );
  return { css: source.toString("utf8"), url, cache: publisherCache(headers) };
}

export async function fetchPublicFont(
  input: string,
  signal?: AbortSignal,
  policy?: PublisherDomainPolicy,
): Promise<{
  source: Buffer;
  type: string;
  cache?: PublisherCache;
}> {
  const { source, headers } = await downloadPublicUrl(
    input,
    {
      accept:
        "font/woff2,font/woff,application/font-woff,application/octet-stream",
      acceptsType: (type) =>
        /^(?:font\/woff2?|application\/(?:font-woff2?|x-font-woff|octet-stream))$/.test(
          mimeType(type),
        ),
      maxBytes: 512 * 1024,
      timeoutMs: 4500,
      asset: true,
    },
    signal,
    policy,
  );
  const signature = source.toString("latin1", 0, 4);
  const cache = publisherCache(headers);
  if (signature === "wOF2") return { source, type: "font/woff2", cache };
  if (signature === "wOFF") return { source, type: "font/woff", cache };
  throw new Error("Invalid web font.");
}

const rasterCache = cachePublisherAsset<
  Awaited<ReturnType<typeof fetchPublicRaster>>
>(32, 16 * 1024 * 1024);
const stylesheetCache = cachePublisherAsset<
  Awaited<ReturnType<typeof fetchPublicStylesheet>>
>(24, 4 * 1024 * 1024);
const fontCache = cachePublisherAsset<
  Awaited<ReturnType<typeof fetchPublicFont>>
>(16, 4 * 1024 * 1024);

export const cachedPublicRaster: typeof fetchPublicRaster = (
  url,
  maxBytes,
  signal,
  policy = publisherDomainPolicy(),
) =>
  rasterCache(`${policy.key}:${maxBytes}:${url}`, () =>
    fetchPublicRaster(url, maxBytes, signal, policy),
  );
export const cachedPublicStylesheet: typeof fetchPublicStylesheet = (
  url,
  signal,
  policy = publisherDomainPolicy(),
) =>
  stylesheetCache(`${policy.key}:${url}`, () =>
    fetchPublicStylesheet(url, signal, policy),
  );
export const cachedPublicFont: typeof fetchPublicFont = (
  url,
  signal,
  policy = publisherDomainPolicy(),
) =>
  fontCache(`${policy.key}:${url}`, () => fetchPublicFont(url, signal, policy));
