import { z } from "zod";
import { publicHttpsUrl } from "../net";
import { ROUTE_IDS, STAGES, type App, type Correction, type Draft, type Evidence, type PageEvidence } from "../schema";
import { STAGE_LABEL } from "../time";
import { generate, type Usage } from "./model";
import { isOfficial } from "./research";

const TIME = /\b(hours?|days?|weeks?|months?|minutes?|immediate(ly)?|instant(ly)?)\b/i;
const bare = (u: string) => u.replace(/[#?].*$/, "").replace(/\/$/, "");

/** Rules that code can enforce. Run before the reviewer reads the draft, and again on what it changed. */
export function tidy(draft: Draft, app: App, evidence: Evidence[], seenUrls: Set<string>): Draft {
  const known = new Set(evidence.map((e) => e.id));
  const ids = (list: string[]) => [...new Set(list)].filter((id) => known.has(id));
  const seen = new Set([...seenUrls, ...evidence.flatMap((e) => (e.kind === "test" ? (e.result.match(/https:\/\/[^\s,)]+?(?=[.,)]?(?:\s|$))/g) ?? []) : [e.url]))].map(bare));
  // An address must be on the provider's site or on a page the agent actually came across.
  const link = (raw: string) => {
    const url = publicHttpsUrl(raw);
    return url && (isOfficial(url.href, app.domains) || seen.has(bare(url.href))) ? url.href : "";
  };
  const withIds = <T extends { evidence: string[] }>(x: T): T => ({ ...x, evidence: ids(x.evidence) });
  const order = (a: number, b: number): [number, number] => (a <= b ? [a, b] : [b, a]);

  const stage = (list: Draft["routes"][number]["stages"], id: (typeof STAGES)[number]) => {
    const s = list.find((x) => x.id === id);
    if (!s) return { id, applies: false, who: "", gate: "", earn_first: "", wait_days_min: 0, wait_days_max: 0, wait_basis: "none" as const, evidence: [] };
    const cited = ids(s.evidence);
    const timed = evidence.filter((e): e is PageEvidence => e.kind === "page" && cited.includes(e.id) && TIME.test(e.quotes.join(" ")));
    // "The provider states it" needs a quote of the provider's own that mentions a length of time.
    let basis = s.wait_basis;
    if (basis === "provider_states" && !timed.some((e) => e.official)) basis = "third_party";
    if (basis === "third_party" && !timed.length) basis = "estimate";
    if (s.wait_days_min < 0 || s.wait_days_max < 0) basis = "unknown";
    else if (s.wait_days_max === 0) basis = "none";
    const [min, max] = basis === "unknown" ? [-1, -1] : order(s.wait_days_min, s.wait_days_max);
    return { ...s, evidence: cited, wait_basis: basis, wait_days_min: min, wait_days_max: max };
  };
  const routes = draft.routes.slice(0, ROUTE_IDS.length).map((r, i) => ({ ...r, id: ROUTE_IDS[i]!, stages: STAGES.map((id) => stage(r.stages, id)) }));
  const rename = new Map(draft.routes.map((r, i) => [r.id, ROUTE_IDS[i]!]));
  const routeIds = <T extends { routes: Draft["steps"][number]["routes"] }>(x: T): T => {
    const list = [...new Set(x.routes.flatMap((id) => rename.get(id) ?? []))];
    return { ...x, routes: list.length === routes.length ? [] : list };
  };

  return {
    ...draft,
    routes,
    shortcuts: draft.shortcuts.map(withIds),
    requirements: draft.requirements.map((r) => routeIds(withIds(r))),
    steps: draft.steps
      .map((s) => {
        const [min, max] = order(Math.max(0, s.minutes_min), Math.max(0, s.minutes_max));
        return routeIds(withIds({ ...s, link: link(s.link), minutes_min: min, minutes_max: max }));
      })
      .sort((a, b) => STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage)),
    catches: draft.catches.map((c) => routeIds(withIds(c))),
    scopes: draft.scopes.map(withIds),
    oauth: withIds({ ...draft.oauth, authorize_url: link(draft.oauth.authorize_url), token_url: link(draft.oauth.token_url), console_url: link(draft.oauth.console_url) }),
    support: withIds({ ...draft.support, url: link(draft.support.url) }),
  };
}

const ReviewSchema = z.object({
  issues: z.array(
    z.object({
      ref: z.string().describe("The ref of the item, copied exactly"),
      problem: z.enum(["overstated", "unsupported", "contradicted", "wrong_source"]),
      reason: z.string().describe("Under 25 words, for a developer to read. Say what the source says. Never mention ids such as E3."),
      fixes: z.array(
        z.object({
          field: z.string().describe("The name of one field of that item"),
          value: z.string().describe("The full new value. Numbers as digits, -1 for an unknown wait. Empty to remove it."),
        }),
      ).describe("Every field that has to change so nothing wrong is left behind. Empty for wrong_source."),
      evidence: z.array(z.string()).describe("Ids of the quotes or tests that do support the item once fixed. Empty if none does."),
    }),
  ),
});
type Issue = z.infer<typeof ReviewSchema>["issues"][number];

const SYSTEM = `You check a developer guide against its sources. You get every quote and live test, by id, and every item in the guide with its fields and the ids it cites.

Report an item only when a developer could be misled:
- overstated: it drops a condition or claims more than the quotes say.
- contradicted: any quote or test says otherwise, even one the item does not cite.
- unsupported: no quote addresses its main factual claim.
- wrong_source: the item is right, but the ids it cites do not support it. Give the ids that do.

Think hardest about the headline, the summary and the stages. Would a developer who acted on them break the provider's rules, or find that customers cannot really connect? If a stage says any customer can connect, check that nothing in the quotes limits that route to pilots, testing or non-commercial use. If a requirement only applies under a condition, the headline and stage must keep that condition.

A length of time from a provider covers one round and is rarely a promise. Correct wording that turns it into a guarantee.

When you correct an item, fix every field the problem touches: the title as well as the detail, the values to paste, the advice for getting stuck, the earn_first line, the days. Do not leave the old claim standing in another field, and check whether the headline or summary repeats it.

General setup advice, estimates of hands-on time and ordinary OAuth knowledge are fine without a quote. Do not report style, and do not remove a true detail that any quote supports. Most items are usually fine, so an empty list is a good answer.

Write in the same plain style as the original.`;

type Item = Record<string, unknown> & { evidence?: string[] };

const EDITABLE: Record<string, string[]> = {
  stages: ["who", "gate", "earn_first", "wait_days_min", "wait_days_max"],
  routes: ["name", "about", "difficulty_reason"],
  shortcuts: ["title", "detail"],
  requirements: ["title", "detail"],
  steps: ["title", "detail", "paste", "if_stuck"],
  catches: ["title", "detail"],
  scopes: ["scope", "allows", "gate"],
  oauth: ["pkce", "token_lifetime", "redirect_rules"],
  support: ["where", "email_body"],
  answer: ["headline", "summary"],
};
const GATES = ["none", "review", "strict_review", "partner_only", "unknown"];

/** Finds the live object behind a ref such as "steps.2" or "stages.a.customers". */
function find(draft: Draft, ref: string): { kind: string; item: Item; where: string } | null {
  const [kind = "", key = "", sub = ""] = ref.split(".");
  if (kind === "answer") return { kind, item: draft as unknown as Item, where: "The short answer" };
  if (kind === "oauth") return { kind, item: draft.oauth, where: "OAuth settings" };
  if (kind === "support") return { kind, item: draft.support, where: "Ask the provider" };
  if (kind === "routes" || kind === "stages") {
    const route = draft.routes.find((r) => r.id === key);
    if (!route) return null;
    if (kind === "routes") return { kind, item: route as unknown as Item, where: route.name };
    const stage = route.stages.find((s) => s.id === sub);
    return stage ? { kind, item: stage, where: draft.routes.length > 1 ? `${STAGE_LABEL[stage.id]}, ${route.name.toLowerCase()}` : STAGE_LABEL[stage.id] } : null;
  }
  const list = kind === "shortcuts" || kind === "requirements" || kind === "steps" || kind === "catches" || kind === "scopes" ? draft[kind] : null;
  const item = list?.[Number(key)] as Item | undefined;
  return item ? { kind, item, where: String(item.title ?? item.scope) } : null;
}

export function items(draft: Draft): Record<string, unknown>[] {
  const pick = (ref: string) => {
    const f = find(draft, ref)!;
    return { ref, ...Object.fromEntries(EDITABLE[f.kind]!.map((k) => [k, f.item[k]]).filter(([, v]) => v !== "")), cites: f.kind === "answer" || f.kind === "routes" ? undefined : f.item.evidence };
  };
  return [
    pick("answer"),
    ...draft.routes.flatMap((r) => [pick(`routes.${r.id}`), ...r.stages.filter((s) => s.applies).map((s) => ({ ...pick(`stages.${r.id}.${s.id}`), wait_basis: s.wait_basis }))]),
    ...(["shortcuts", "requirements", "steps", "catches", "scopes"] as const).flatMap((k) => draft[k].map((_, i) => pick(`${k}.${i}`))),
    pick("oauth"),
    pick("support"),
  ];
}

const FIELD: Record<string, string> = { who: "Who can connect", earn_first: "First", wait_days_min: "Shortest wait in days", wait_days_max: "Longest wait in days", paste: "Values to copy", if_stuck: "If stuck", gate: "Gate", pkce: "PKCE", token_lifetime: "Token lifetime", redirect_rules: "Redirect rules", email_body: "Email" };
const NEVER_EMPTY = new Set(["title", "detail", "headline", "summary", "name", "about", "scope", "gate", "who", "allows"]);

export function applyIssues(draft: Draft, issues: Issue[]): { draft: Draft; corrections: Correction[] } {
  const next = structuredClone(draft);
  const corrections: Correction[] = [];
  for (const issue of issues) {
    const found = find(next, issue.ref);
    if (!found) continue;
    const { kind, item, where } = found;
    const before: string[] = [];
    const after: string[] = [];
    for (const { field, value } of issue.fixes) {
      if (!EDITABLE[kind]!.includes(field)) continue;
      const old = item[field];
      let now: string | number = value.trim();
      if (typeof old === "number") {
        now = Number(now);
        if (!Number.isFinite(now)) continue;
      }
      if (kind === "scopes" && field === "gate" && !GATES.includes(String(now))) now = "unknown";
      if (now === "" && NEVER_EMPTY.has(field)) continue;
      if (old === now) continue;
      const name = FIELD[field] ? `${FIELD[field]}: ` : "";
      if (old !== "") before.push(`${name}${old}`);
      after.push(now === "" ? `${name}removed` : `${name}${now}`);
      item[field] = now;
    }
    // A wrong id is put right without bothering the reader. Losing the only source is worth telling them.
    if (item.evidence && kind !== "routes") item.evidence = issue.evidence;
    if (issue.problem === "wrong_source" && !after.length) continue;
    corrections.push({
      where,
      before: before.join(" "),
      after: after.join(" ") || "Kept, but marked as not confirmed.",
      reason: issue.reason,
    });
  }
  return { draft: next, corrections };
}

export async function review(draft: Draft, evidence: Evidence[], usage: Usage, until: number) {
  const sources = evidence.map((e) =>
    e.kind === "page" ? { id: e.id, quotes: e.quotes, page: e.title, outside_source: !e.official } : { id: e.id, test: e.name, outcome: e.outcome, result: e.result },
  );
  const { issues } = await generate({
    system: SYSTEM,
    schema: ReviewSchema,
    usage,
    until,
    thinking: "medium",
    input: `Sources:\n${JSON.stringify(sources, null, 1)}\n\nGuide:\n${JSON.stringify(items(draft), null, 1)}`,
  });
  return applyIssues(draft, issues);
}
