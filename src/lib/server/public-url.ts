import { lookup } from "node:dns/promises";
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import { Buffer } from "node:buffer";
import ipaddr from "ipaddr.js";

const redirectStatuses = new Set([301, 302, 303, 307, 308]);

export class PublicDownloadError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

export function isPublicAddress(input: string) {
  const address = ipaddr.parse(input);
  if (address.range() !== "unicast") return false;
  return address.kind() === "ipv4" ||
    (address as ipaddr.IPv6).match(ipaddr.IPv6.parse("2000::"), 3);
}

function requestPublicUrl(
  url: URL,
  address: string,
  signal: AbortSignal,
  accept: string,
) {
  const request = url.protocol === "https:" ? https.request : http.request;
  return new Promise<IncomingMessage>((resolve, reject) => {
    const outgoing = request({
      protocol: url.protocol,
      // Connect to the exact IP we validated. Host and TLS still identify the original site.
      hostname: address,
      port: url.port || undefined,
      servername: url.hostname.replace(/^\[|\]$/g, ""),
      path: url.pathname + url.search,
      agent: false,
      signal,
      headers: {
        host: url.host,
        accept,
        "accept-encoding": "identity",
        "user-agent": "Bookmarkable/0.1",
      },
    }, resolve);
    outgoing.on("error", reject);
    outgoing.end();
  });
}

type Download = {
  accept: string;
  acceptsType: (type: string) => boolean;
  maxBytes: number;
  timeoutMs: number;
};

async function downloadPublicUrl(
  input: string,
  { accept, acceptsType, maxBytes, timeoutMs }: Download,
  signal?: AbortSignal,
) {
  const timeout = AbortSignal.timeout(timeoutMs);
  signal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let url = new URL(input);

  for (let redirects = 0; redirects <= 4; redirects += 1) {
    signal.throwIfAborted();
    if (
      !["http:", "https:"].includes(url.protocol) || url.username ||
      url.password || url.port
    ) {
      throw new PublicDownloadError(
        "unsupported_address",
        "Unsupported article address.",
      );
    }
    const hostname = url.hostname.replace(/^\[|\]$/g, "");
    const addresses = await lookup(hostname, { all: true });
    if (
      !addresses.length ||
      addresses.some(({ address }) => !isPublicAddress(address))
    ) {
      throw new PublicDownloadError(
        "nonpublic_address",
        "Article address is not public.",
      );
    }
    const [{ address }] = addresses.sort((left, right) =>
      left.family - right.family
    );
    signal.throwIfAborted();
    const response = await requestPublicUrl(url, address, signal, accept);
    const status = response.statusCode ?? 0;
    const location = response.headers.location;

    if (location && redirectStatuses.has(status)) {
      response.destroy();
      url = new URL(location, url);
      continue;
    }

    const contentType = response.headers["content-type"] || "";
    if (
      status !== 200 ||
      !acceptsType(contentType) ||
      Number(response.headers["content-length"]) > maxBytes
    ) {
      response.destroy();
      throw new PublicDownloadError(
        status === 200 ? "unsupported_content" : `http_${status}`,
        "The site did not return supported content.",
      );
    }

    const parts: Buffer[] = [];
    let size = 0;
    for await (const part of response) {
      const chunk = Buffer.from(part);
      size += chunk.byteLength;
      if (size > maxBytes) {
        response.destroy();
        throw new PublicDownloadError(
          "content_too_large",
          "Content exceeds the download limit.",
        );
      }
      parts.push(chunk);
    }
    return { source: Buffer.concat(parts), url: url.href, contentType };
  }

  throw new PublicDownloadError(
    "too_many_redirects",
    "Too many article redirects.",
  );
}

export function fetchPublicPage(input: string, signal?: AbortSignal) {
  return downloadPublicUrl(input, {
    accept: "text/html,application/xhtml+xml",
    acceptsType: (type) =>
      /^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(type),
    maxBytes: 3 * 1024 * 1024,
    timeoutMs: 12_000,
  }, signal);
}

const rasterTypes = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/avif",
];

function mimeType(header: string) {
  return header.split(";")[0].trim().toLowerCase();
}

export function matchesRasterType(source: Uint8Array, type: string) {
  const bytes = Buffer.from(
    source.buffer,
    source.byteOffset,
    source.byteLength,
  );
  switch (type) {
    case "image/jpeg":
      return bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    case "image/png":
      return bytes.subarray(0, 8).equals(
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      );
    case "image/gif":
      return /^GIF8[79]a$/.test(bytes.toString("latin1", 0, 6));
    case "image/webp":
      return bytes.toString("latin1", 0, 4) === "RIFF" &&
        bytes.toString("latin1", 8, 12) === "WEBP";
    case "image/avif":
      return bytes.toString("latin1", 4, 8) === "ftyp" &&
        /^(avif|avis)$/.test(bytes.toString("latin1", 8, 12));
    default:
      return false;
  }
}

export async function fetchPublicRaster(
  input: string,
  maxBytes: number,
  signal?: AbortSignal,
) {
  const { source, contentType } = await downloadPublicUrl(input, {
    accept: rasterTypes.join(","),
    acceptsType: (type) => rasterTypes.includes(mimeType(type)),
    maxBytes,
    timeoutMs: 4500,
  }, signal);
  const type = mimeType(contentType);
  if (!matchesRasterType(source, type)) {
    throw new Error("Invalid raster image.");
  }
  return { source, type };
}
