import { lookup as dnsLookup } from "node:dns";
import https from "node:https";
import type { LookupFunction } from "node:net";
import ipaddr from "ipaddr.js";

/** Only public internet addresses. Blocks loopback, private, link-local and cloud metadata ranges. */
export function isPublicAddress(address: string): boolean {
  try {
    return ipaddr.process(address).range() === "unicast";
  } catch {
    return false;
  }
}

/** Checked at connect time, so a hostname cannot pass a check and then resolve somewhere else. */
const publicOnlyLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 4);
    const list = Array.isArray(addresses) ? addresses : [];
    if (!list.length || list.some((a) => !isPublicAddress(a.address))) {
      return callback(new Error("Address is not on the public internet"), "", 4);
    }
    if (options.all) return callback(null, list);
    callback(null, list[0]!.address, list[0]!.family);
  });
};

export function publicHttpsUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  if (url.port && url.port !== "443") return null;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (ipaddr.isValid(host) || !host.includes(".")) return null;
  return url;
}

export type SafeResponse = { status: number; location: string | null; type: string; body: string };

/** One request, no redirects followed, size and time capped. */
export function safeRequest(
  raw: string,
  init: { method?: "GET" | "POST"; body?: string; accept?: string; timeoutMs?: number; maxBytes?: number } = {},
): Promise<SafeResponse> {
  const url = publicHttpsUrl(raw);
  if (!url) return Promise.reject(new Error("Not a public https address"));
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method: init.method ?? "GET",
        lookup: publicOnlyLookup,
        signal: AbortSignal.timeout(init.timeoutMs ?? 8000),
        headers: {
          "user-agent": "Mozilla/5.0 (compatible; Scopeout/0.1; OAuth setup checker)",
          accept: init.accept ?? "text/html,application/json;q=0.9,*/*;q=0.5",
          ...(init.body
            ? { "content-type": "application/x-www-form-urlencoded", "content-length": Buffer.byteLength(init.body) }
            : {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        const done = () =>
          resolve({
            status: res.statusCode ?? 0,
            location: res.headers.location ?? null,
            type: res.headers["content-type"] ?? "",
            body: Buffer.concat(chunks).toString("utf8"),
          });
        res.on("data", (c: Buffer) => {
          size += c.length;
          chunks.push(c);
          if (size > (init.maxBytes ?? 128_000)) {
            done();
            req.destroy();
          }
        });
        res.on("end", done);
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.end(init.body);
  });
}
