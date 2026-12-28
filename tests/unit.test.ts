import { describe, expect, it } from "vitest";
import { describeAuthorize, describeConsole, describeDiscovery, describeToken } from "@/lib/checks";
import { stableSlug } from "@/lib/agent/research";
import { isPublicAddress, publicHttpsUrl, safeRequest } from "@/lib/net";
import { checkQuote, unquotedNames, unquotedNumbers } from "@/lib/quote";
import { trustOf, type Evidence } from "@/lib/schema";
import { daysText, totalFor, workText } from "@/lib/time";
import { applyIssues, tidy } from "@/lib/agent/review";
import type { App, Draft } from "@/lib/schema";

describe("quotes", () => {
  const page = "Apps in **testing** mode are limited to [100 users](https://x.test/a). Verification can take\n\nup to 10 business days — sometimes more.";
  it("accepts exact wording whatever the formatting", () => {
    expect(checkQuote("Apps in testing mode are limited to 100 users.", page).ok).toBe(true);
    expect(checkQuote("Verification can take up to 10 business days - sometimes more", page).ok).toBe(true);
  });
  it("refuses changed, stitched or tiny quotes", () => {
    expect(checkQuote("Apps in testing mode are limited to 50 users.", page).ok).toBe(false);
    expect(checkQuote("Apps in testing mode ... up to 10 business days", page).ok).toBe(false);
    expect(checkQuote("100 users", page).ok).toBe(false);
  });
  it("does not match the tail of a bigger number or word", () => {
    expect(checkQuote("5 days for a review", "Allow 15 days for a review.").ok).toBe(false);
    expect(checkQuote("5 days for a review", "Allow 1.5 days for a review.").ok).toBe(false);
    expect(checkQuote("5 days for a review", "Allow 15 days for a review, or 5 days for a review of updates.").ok).toBe(true);
  });
  it("accepts languages without spaces between words", () => {
    expect(checkQuote("应用审核需要五个工作日", "提交后，应用审核需要五个工作日。").ok).toBe(true);
  });
});

describe("permission names in claims", () => {
  it("must come from the quotes, and can be quoted alone", () => {
    expect(unquotedNames("Use data.records:read and data.records:write", ["`data.records:read` See the data in records"])).toEqual(["data.records:write"]);
    expect(unquotedNames("Send people to https://a.b/c_d:e with chat:write", ["chat:write"])).toEqual([]);
    expect(checkQuote("data.records:write", "Scopes: `data.records:write` lets you edit").ok).toBe(true);
    expect(checkQuote("records:write", "Scopes: `data.records:writer`").ok).toBe(false);
  });
});

describe("numbers in claims", () => {
  it("must come from the quote", () => {
    expect(unquotedNumbers("Limited to 5,000 requests and 10,000 points", ["OAuth app | 5,000 | per hour"])).toEqual(["10000"]);
    expect(unquotedNumbers("OAuth2 apps using S256 get 3 images", ["one to three images"])).toEqual([]);
    expect(unquotedNumbers("Changed on May 29, 2025", ["we are changing limits"], "docs.x.dev/changelog/2025/05/29")).toEqual([]);
  });
});

describe("app addresses", () => {
  it("stay the same when the agent uses a longer name", () => {
    expect(stableSlug("QuickBooks", "QuickBooks Online")).toBe("quickbooks");
    expect(stableSlug("https://linear.app", "Linear")).toBe("linear");
    expect(stableSlug("Notion", "Notion")).toBe("notion");
    expect(stableSlug("X", "X Pro")).toBe("x-pro");
  });
});

describe("network guard", () => {
  it("blocks private, loopback and metadata addresses", () => {
    for (const ip of ["127.0.0.1", "10.0.0.1", "192.168.1.1", "169.254.169.254", "::1", "fd00::1", "::ffff:127.0.0.1", "100.64.0.1", "0.0.0.0"]) {
      expect(isPublicAddress(ip), ip).toBe(false);
    }
    expect(isPublicAddress("8.8.8.8")).toBe(true);
  });
  it("only takes plain public https addresses", () => {
    for (const u of ["http://slack.com", "https://127.0.0.1", "https://[::1]/", "https://localhost", "https://a:b@slack.com", "https://slack.com:8443", "file:///etc/passwd", "nope"]) {
      expect(publicHttpsUrl(u), u).toBeNull();
    }
    expect(publicHttpsUrl("https://slack.com/x")?.href).toBe("https://slack.com/x");
  });
  it("refuses a public name that resolves to a private address", async () => {
    await expect(safeRequest("https://localtest.me/")).rejects.toThrow();
  });
});

describe("provider tests", () => {
  const res = (status: number, body = "", location: string | null = null) => ({ status, body, location, type: "" });
  it("reads a standard token error as a live endpoint", () => {
    expect(describeToken("u", res(401, '{"error":"invalid_client"}')).outcome).toBe("pass");
    expect(describeToken("u", res(404)).outcome).toBe("fail");
  });
  it("does not call a blocked request a pass", () => {
    expect(describeAuthorize("https://a.b/authorize", res(403)).outcome).toBe("info");
    expect(describeAuthorize("https://a.b/authorize", res(302, "", "https://a.b/outage")).outcome).toBe("info");
    expect(describeAuthorize("https://a.b/authorize", res(302, "", "/login?x=1")).outcome).toBe("pass");
    expect(describeToken("u", res(429, '{"message":"slow down"}')).outcome).toBe("info");
    expect(describeConsole("https://a.b/apps", res(200, "<title>Sign in</title>")).result).toContain("Needs a sign-in");
  });
  it("ignores pages that are not OAuth settings", () => {
    expect(describeDiscovery("u", "<html>")).toBeNull();
    expect(describeDiscovery("u", '{"authorization_endpoint":"https://a.b/c","registration_endpoint":"https://a.b/r"}')?.result).toContain("registration endpoint");
    const other = describeDiscovery("u", '{"authorization_endpoint":"https://accounts.b/x"}', "https://app.b/authorize");
    expect(other?.outcome).toBe("info");
  });
});

describe("trust", () => {
  const e = [
    { id: "E1", kind: "page", official: true },
    { id: "E2", kind: "page", official: false },
    { id: "T1", kind: "test", outcome: "pass" },
    { id: "T2", kind: "test", outcome: "fail" },
  ] as Evidence[];
  it("comes from the evidence, not from the writer", () => {
    expect(trustOf(["E2", "E1"], e)).toBe("official");
    expect(trustOf(["E2"], e)).toBe("third_party");
    expect(trustOf(["T1"], e)).toBe("tested");
    expect(trustOf(["T1", "E1"], e)).toBe("official");
    expect(trustOf(["T2"], e)).toBe("unconfirmed");
    expect(trustOf(["E99"], e)).toBe("unconfirmed");
  });
});

const app: App = { slug: "acme", name: "Acme", website: "https://acme.com", domains: ["acme.com"], about: "" };
const pageOf = (id: string, quote: string, official = true) => ({ id, kind: "page", official, quotes: [quote], url: "https://acme.com/docs", title: "", claim: "", topic: "", readAt: "" }) as Evidence;
const draftOf = (over: Partial<Draft["routes"][number]["stages"][number]> = {}): Draft => ({
  headline: "Ten days", summary: "Ten days of review", shortcuts: [], requirements: [], catches: [], unknowns: [], scopes: [],
  routes: [{ id: "a", name: "Read", about: "", difficulty: "easy", difficulty_reason: "", stages: [
    { id: "customers", applies: true, who: "Anyone", gate: "Pass review.", earn_first: "10 installs", wait_days_min: 0, wait_days_max: 10, wait_basis: "provider_states", evidence: ["E1", "E2"], ...over },
  ] }],
  steps: [{ title: "Build", detail: "Ask for x:read", stage: "build", routes: [], owner: "agent", minutes_min: 10, minutes_max: 20, link: "https://evil.example/a", paste: "x:read x:write", if_stuck: "", evidence: ["E1"] }],
  oauth: { authorize_url: "https://acme.com/authorize", token_url: "https://evil.example/token", console_url: "", pkce: "", token_lifetime: "", redirect_rules: "", evidence: [] },
  support: { where: "", url: "", email_subject: "", email_body: "", evidence: [] },
});

describe("rules applied to a draft", () => {
  it("drops addresses the provider does not run and no page mentioned", () => {
    const d = tidy(draftOf(), app, [pageOf("E1", "Review takes 10 days")], new Set());
    expect(d.oauth.authorize_url).toBe("https://acme.com/authorize");
    expect(d.oauth.token_url).toBe("");
    expect(d.steps[0]!.link).toBe("");
  });
  it("only says the provider states a wait when the provider's own quote has one", () => {
    const basis = (...e: Evidence[]) => tidy(draftOf(), app, e, new Set()).routes[0]!.stages.find((s) => s.id === "customers")!.wait_basis;
    expect(basis(pageOf("E1", "Review takes 10 days"))).toBe("provider_states");
    expect(basis(pageOf("E1", "A review is required"), pageOf("E2", "Mine took 10 days", false))).toBe("third_party");
    expect(basis(pageOf("E1", "A review is required"))).toBe("estimate");
  });
  it("corrects every field an issue touches", () => {
    const fix = (field: string, value: string) => ({ field, value });
    const { draft, corrections } = applyIssues(draftOf(), [
      { ref: "stages.a.customers", problem: "contradicted", reason: "r", evidence: ["E1"], fixes: [fix("gate", "Pass two reviews."), fix("earn_first", ""), fix("wait_days_max", "-1"), fix("wait_basis", "none")] },
      { ref: "steps.0", problem: "unsupported", reason: "r", evidence: [], fixes: [fix("paste", "x:read")] },
      { ref: "steps.0", problem: "wrong_source", reason: "r", evidence: ["E2"], fixes: [] },
    ]);
    expect(draft.routes[0]!.stages[0]).toMatchObject({ gate: "Pass two reviews.", earn_first: "", wait_days_max: -1, wait_basis: "provider_states" });
    expect(draft.steps[0]).toMatchObject({ paste: "x:read", evidence: ["E2"] });
    expect(corrections).toHaveLength(2);
    const t = totalFor(tidy(draft, app, [pageOf("E1", "10 days")], new Set()), tidy(draft, app, [pageOf("E1", "10 days")], new Set()).routes[0]!, "customers");
    expect(t).toMatchObject({ open: true, earn: [], workMax: 20 });
  });
});

describe("time", () => {
  it("reads naturally", () => {
    expect(daysText(0, 0)).toBe("No waiting");
    expect(daysText(14, 28)).toBe("2 to 4 weeks");
    expect(daysText(0, 3)).toBe("Up to 3 days");
    expect(daysText(0, 84)).toBe("Up to 12 weeks");
    expect(daysText(14, 14)).toBe("About 2 weeks");
    expect(daysText(5, 14)).toBe("5 to 14 days");
    expect(daysText(42, 42)).toBe("About 6 weeks");
    expect(daysText(0, 23)).toBe("Up to 4 weeks");
    expect(workText(25, 40)).toBe("25 to 40 minutes");
    expect(workText(120, 480)).toBe("2 to 8 hours");
  });
});
