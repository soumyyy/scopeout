import { publicHttpsUrl, safeRequest, type SafeResponse } from "./net";
import type { TestEvidence } from "./schema";

/**
 * Real requests against the provider. No account, no credentials, nothing registered:
 * each one shows how the provider's OAuth endpoints behave to an app it has never seen.
 */

export type CheckInput = { authorize_url: string; token_url: string; console_url: string; issuer_url: string };
type Result = Omit<TestEvidence, "id" | "kind" | "at">;

const PROBE = { client_id: "scopeout-check", redirect_uri: "https://example.com/callback" };

const same = (a: string, b: string) => a.replace(/[?#].*$/, "").replace(/\/$/, "") === b.replace(/[?#].*$/, "").replace(/\/$/, "");

/** `authorize` is the address from the docs. One company often publishes settings for a different sign-in service too. */
export function describeDiscovery(url: string, body: string, authorize = ""): Result | null {
  let doc: Record<string, unknown>;
  try {
    doc = JSON.parse(body);
  } catch {
    return null;
  }
  if (!doc || typeof doc !== "object" || typeof doc.authorization_endpoint !== "string") return null;
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === "string").join(", ") : "");
  const parts = [`Authorize: ${doc.authorization_endpoint}. Token: ${String(doc.token_endpoint ?? "not listed")}.`];
  const pkce = list(doc.code_challenge_methods_supported);
  parts.push(pkce ? `PKCE methods: ${pkce}.` : "PKCE support is not listed.");
  const grants = list(doc.grant_types_supported);
  if (grants) parts.push(`Grants: ${grants}.`);
  if (typeof doc.registration_endpoint === "string") {
    parts.push(`Lists a registration endpoint (${doc.registration_endpoint}), so an agent may be able to register an app without the console.`);
  }
  if (authorize && !same(authorize, doc.authorization_endpoint)) {
    return {
      name: "Published OAuth settings",
      outcome: "info",
      result: `Found settings for another sign-in service of the same company (${doc.authorization_endpoint}), not for the address in the docs. They say nothing about this OAuth app.`,
      url,
    };
  }
  return { name: "Published OAuth settings", outcome: "pass", result: parts.join(" "), url };
}

const OAUTH_ERROR = /invalid|unauthori[sz]ed|unsupported|incorrect|unknown|missing|denied|not.?found|bad/i;
const SIGN_IN = /(log|sign)[-_]?in|\bsso\b|\/auth|oauth|authenticate|account(s|chooser)?\b/i;
const target = (location: string | null, from: string) => {
  try {
    return new URL(location ?? "", from);
  } catch {
    return null;
  }
};
const short = (u: URL | null) => (u ? `${u.hostname}${u.pathname}`.replace(/\/$/, "").slice(0, 80) : "another page");

export function describeToken(url: string, res: SafeResponse): Result {
  const name = "Token endpoint";
  let code = "";
  try {
    const body = JSON.parse(res.body) as { error?: unknown; message?: unknown };
    code = typeof body.error === "string" ? body.error : typeof body.message === "string" ? body.message : "";
  } catch {
    code = /error=([a-z_]+)/.exec(res.body)?.[1] ?? "";
  }
  if (res.status === 404) return { name, outcome: "fail", result: "Returned 404, so this address is probably wrong or outdated.", url };
  if (res.status >= 500) return { name, outcome: "fail", result: `Returned a server error (${res.status}).`, url };
  if (res.status === 429) return { name, outcome: "info", result: "Too many requests just now, so we could not test it.", url };
  if (code && OAUTH_ERROR.test(code)) return { name, outcome: "pass", result: `Live. It rejected a made-up app with "${code.slice(0, 120)}" (HTTP ${res.status}).`, url };
  return { name, outcome: "info", result: `Answered with HTTP ${res.status} and no standard OAuth error.`, url };
}

export function describeAuthorize(url: string, res: SafeResponse): Result {
  const name = "Consent page";
  if (res.status === 404) return { name, outcome: "fail", result: "Returned 404, so this address is probably wrong or outdated.", url };
  if (res.status >= 500) return { name, outcome: "fail", result: `Returned a server error (${res.status}).`, url };
  if (res.location?.startsWith(PROBE.redirect_uri)) {
    return { name, outcome: "info", result: "Redirected to an unregistered address, which is unusual. Check the redirect rules yourself.", url };
  }
  if (res.status >= 300 && res.status < 400) {
    const to = target(res.location, url);
    return to && SIGN_IN.test(to.hostname + to.pathname)
      ? { name, outcome: "pass", result: "Live. It asks people to sign in before showing consent.", url }
      : { name, outcome: "info", result: `Answers, and redirects to ${short(to)}. We could not tell what happens next.`, url };
  }
  if (res.status === 403 || res.status === 429) {
    return { name, outcome: "info", result: `Blocked our automated request (HTTP ${res.status}), so we could not test it.`, url };
  }
  return res.status >= 400
    ? { name, outcome: "pass", result: `Live. It refused a made-up app (HTTP ${res.status}).`, url }
    : { name, outcome: "info", result: "The page opens. From outside we cannot tell how it treats an app it does not know.", url };
}

export function describeConsole(url: string, res: SafeResponse): Result {
  const name = "Developer console";
  if (res.status === 404) return { name, outcome: "fail", result: "Returned 404, so this address is probably wrong or outdated.", url };
  const needsYou = { name, outcome: "pass" as const, result: "Needs a sign-in, so this is where you take over from an agent.", url };
  if (res.status >= 300 && res.status < 400) {
    const to = target(res.location, url);
    return to && SIGN_IN.test(to.hostname + to.pathname) ? needsYou : { name, outcome: "info", result: `Redirects to ${short(to)}.`, url };
  }
  if (res.status >= 400) return { name, outcome: "info", result: `Refused our request (HTTP ${res.status}). Open it yourself while signed in.`, url };
  if (/<input[^>]+type=["']?password|<title>[^<]*(log|sign)\s?in/i.test(res.body)) return needsYou;
  return { name, outcome: "info", result: "The page opens, but we could not tell whether creating an app needs a sign-in. Expect that it does.", url };
}

async function attempt(name: string, url: string, run: () => Promise<Result | null>): Promise<Result | null> {
  try {
    return await run();
  } catch (err) {
    const reason = err instanceof Error && err.name === "TimeoutError" ? "did not answer in time" : "could not be reached";
    return { name, outcome: "fail", result: `The address ${reason}.`, url };
  }
}

export async function runChecks(input: CheckInput): Promise<Result[]> {
  const jobs: Promise<Result | null>[] = [];
  const bases = new Set<string>();
  for (const raw of [input.issuer_url, input.authorize_url, input.token_url]) {
    const u = publicHttpsUrl(raw);
    if (u) bases.add(u.origin);
  }
  const issuer = publicHttpsUrl(input.issuer_url);
  const discoveryUrls = [...bases].flatMap((o) => [
    `${o}/.well-known/oauth-authorization-server`,
    `${o}/.well-known/openid-configuration`,
  ]);
  if (issuer && issuer.pathname.length > 1) {
    discoveryUrls.unshift(`${issuer.origin}${issuer.pathname.replace(/\/$/, "")}/.well-known/openid-configuration`);
  }
  jobs.push(
    (async () => {
      const found = await Promise.all(
        discoveryUrls.map((u) =>
          safeRequest(u, { accept: "application/json" })
            .then((r) => (r.status === 200 ? describeDiscovery(u, r.body, input.authorize_url) : null))
            .catch(() => null),
        ),
      );
      return (
        found.find((r) => r?.outcome === "pass") ?? found.find(Boolean) ?? {
          name: "Published OAuth settings",
          outcome: "info",
          result: "The provider does not publish machine-readable OAuth settings at the standard addresses.",
          url: discoveryUrls[0] ?? "",
        }
      );
    })(),
  );
  if (publicHttpsUrl(input.authorize_url)) {
    const u = new URL(input.authorize_url);
    for (const [k, v] of Object.entries({ ...PROBE, response_type: "code", state: "scopeout" })) u.searchParams.set(k, v);
    jobs.push(attempt("Consent page", input.authorize_url, async () => describeAuthorize(input.authorize_url, await safeRequest(u.href))));
  }
  if (publicHttpsUrl(input.token_url)) {
    const body = new URLSearchParams({ ...PROBE, client_secret: "not-a-secret", grant_type: "authorization_code", code: "not-a-code" });
    jobs.push(
      attempt("Token endpoint", input.token_url, async () =>
        describeToken(input.token_url, await safeRequest(input.token_url, { method: "POST", body: body.toString(), accept: "application/json" })),
      ),
    );
  }
  if (publicHttpsUrl(input.console_url)) {
    jobs.push(attempt("Developer console", input.console_url, async () => describeConsole(input.console_url, await safeRequest(input.console_url))));
  }
  return (await Promise.all(jobs)).filter((r): r is Result => r !== null);
}
