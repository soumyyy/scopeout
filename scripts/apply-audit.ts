// Applies the separate check of the library (research/audit) to the guides.
// Every new quote is looked up on the live page first, by the same code the agents use.
// pnpm apply-audit
import { readFileSync, writeFileSync } from "node:fs";
import { isOfficial } from "../lib/agent/research";
import type { AuditRow } from "../lib/audit";
import { checkQuote } from "../lib/quote";
import type { Guide, PageEvidence } from "../lib/schema";
import { readPages } from "../lib/web";

type Value = string | number | string[];
type Finding = {
  slug: string; point: string; guideSays: string; verdict: "right" | "wrong" | "misleading" | "missing" | "unverifiable";
  sourceSays: string; quote: string; url: string; fix: { path: string; value: Value }[]; attach: string[];
};
type Decision = { result?: AuditRow["result"]; skip?: boolean; drop?: string[]; set?: Record<string, Value>; why: string };
type Node = Record<string, unknown>;

const read = <T>(path: string) => JSON.parse(readFileSync(path, "utf8")) as T;
const findings = read<Finding[]>("research/audit/audit-2.json");
const decisions = read<Record<string, Decision>>("research/audit/decisions.json");
const at = (root: unknown, path: string) => path.split(".").reduce<unknown>((o, k) => (o as Node)?.[k], root) as Node | undefined;

const guides = new Map<string, Guide>();
const rows: AuditRow[] = [];
for (const f of findings) {
  const guide = guides.get(f.slug) ?? read<Guide>(`content/guides/${f.slug}.json`);
  guides.set(f.slug, guide);
  const decision = decisions[`${f.slug}|${f.point}`];
  const row = { slug: f.slug, point: f.point, guideSaid: f.guideSays, sourceSays: f.sourceSays, url: f.url };
  const done = guide.corrections.some((c) => c.where === f.point);

  if (f.verdict !== "right" && !decision?.skip && !done) {
    const page = (await readPages([f.url]))[0]?.page;
    const check = page ? checkQuote(f.quote, page.text) : { ok: false as const, reason: "The page did not load." };
    if (!page || !check.ok) {
      // PDFs and pages behind a browser check can be opened by a person but not by the site's own reader.
      console.warn(`No quote added for ${f.slug}, ${f.point}: ${check.ok ? "" : check.reason}`);
    } else {
      const item: PageEvidence = {
        id: `E${guide.evidence.filter((e) => e.kind === "page").length + 1}`, kind: "page", topic: "other", claim: f.sourceSays, quotes: [f.quote],
        url: page.url, title: page.title, official: isOfficial(page.url, guide.app.domains), readAt: new Date().toISOString(),
      };
      guide.evidence.push(item);
      for (const path of f.attach) {
        const cited = at(guide, path)?.evidence;
        if (Array.isArray(cited)) cited.push(item.id);
      }
    }
  }
  if (!done && f.verdict !== "right") {
    const set = new Map<string, Value>(decision?.skip ? [] : f.fix.map((x) => [x.path, x.value]));
    decision?.drop?.forEach((path) => set.delete(path));
    Object.entries(decision?.set ?? {}).forEach(([path, value]) => set.set(path, value));
    for (const [path, value] of set) {
      const cut = path.lastIndexOf(".");
      const parent = at(guide, path.slice(0, cut));
      if (!parent || parent[path.slice(cut + 1)] === undefined) throw new Error(`${f.slug}: nothing at ${path}`);
      parent[path.slice(cut + 1)] = value;
    }
    if (!decision?.skip) guide.corrections.push({ where: f.point, before: f.guideSays, after: f.sourceSays, reason: "Found by a separate check after the guide was written." });
  }
  const result = f.verdict === "right" || decision?.skip ? "right" : (decision?.result ?? (f.verdict === "wrong" ? "wrong" : f.verdict === "unverifiable" ? "open" : "incomplete"));
  rows.push({ ...row, result });
}
for (const [slug, guide] of guides) writeFileSync(`content/guides/${slug}.json`, `${JSON.stringify(guide, null, 1)}\n`);
writeFileSync("content/audit.json", `${JSON.stringify({ checkedOn: "2026-12-28", rows }, null, 1)}\n`);
const count = (r: string) => rows.filter((x) => x.result === r).length;
console.log(`${rows.length} points: ${count("right")} right, ${count("incomplete")} incomplete, ${count("wrong")} wrong, ${count("open")} open`);
