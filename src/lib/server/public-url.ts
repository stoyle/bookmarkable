import { lookup } from "node:dns/promises";
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import { Buffer } from "node:buffer";
import ipaddr from "ipaddr.js";

const maxBytes = 3 * 1024 * 1024;
const redirectStatuses = new Set([301, 302, 303, 307, 308]);

export function isPublicAddress(input: string) {
  const address = ipaddr.parse(input);
  if (address.range() !== "unicast") return false;
  return address.kind() === "ipv4" ||
    (address as ipaddr.IPv6).match(ipaddr.IPv6.parse("2000::"), 3);
}

function requestPage(url: URL, address: string, signal: AbortSignal) {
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
        accept: "text/html,application/xhtml+xml",
        "accept-encoding": "identity",
        "user-agent": "Bookmarkable/0.1",
      },
    }, resolve);
    outgoing.on("error", reject);
    outgoing.end();
  });
}

export async function fetchPublicPage(input: string, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(12_000);
  signal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let url = new URL(input);

  for (let redirects = 0; redirects <= 4; redirects += 1) {
    signal.throwIfAborted();
    if (
      !["http:", "https:"].includes(url.protocol) || url.username ||
      url.password || url.port
    ) {
      throw new Error("Unsupported article address.");
    }
    const hostname = url.hostname.replace(/^\[|\]$/g, "");
    const addresses = await lookup(hostname, { all: true });
    if (
      !addresses.length ||
      addresses.some(({ address }) => !isPublicAddress(address))
    ) {
      throw new Error("Article address is not public.");
    }
    const [{ address }] = addresses.sort((left, right) =>
      left.family - right.family
    );
    signal.throwIfAborted();
    const response = await requestPage(url, address, signal);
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
      !/^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(contentType) ||
      Number(response.headers["content-length"]) > maxBytes
    ) {
      response.destroy();
      throw new Error("The site did not return a supported article.");
    }

    const parts: Buffer[] = [];
    let size = 0;
    for await (const part of response) {
      const chunk = Buffer.from(part);
      size += chunk.byteLength;
      if (size > maxBytes) {
        response.destroy();
        throw new Error("Article exceeds the download limit.");
      }
      parts.push(chunk);
    }
    return { source: Buffer.concat(parts), url: url.href, contentType };
  }

  throw new Error("Too many article redirects.");
}
