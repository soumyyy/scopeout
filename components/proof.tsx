import { plainQuote, quoteLink } from "@/lib/quote";
import { trustOf, type Evidence, type Trust } from "@/lib/schema";

export const TRUST_LABEL: Record<Trust, string> = {
  tested: "We tested this",
  official: "Provider says",
  third_party: "Outside source",
  unconfirmed: "Not confirmed",
};

/** Shape as well as colour, so the label never depends on colour alone. */
export function TrustMark({ trust }: { trust: Trust }) {
  const line = { fill: "none", stroke: "currentColor", strokeWidth: 2 } as const;
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      {trust === "tested" && <><circle cx="8" cy="8" r="7" fill="currentColor" /><path d="m4.8 8.2 2.2 2.2 4.2-4.6" fill="none" stroke="var(--paper)" strokeWidth="2" /></>}
      {trust === "official" && <circle cx="8" cy="8" r="6.5" fill="currentColor" />}
      {trust === "third_party" && <><circle cx="8" cy="8" r="6" {...line} /><path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor" /></>}
      {trust === "unconfirmed" && <circle cx="8" cy="8" r="6" {...line} strokeDasharray="2.6 2.4" />}
    </svg>
  );
}

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

export function Source({ e }: { e: Evidence }) {
  if (e.kind === "test") {
    return (
      <div>
        <strong>{e.name}{e.outcome === "fail" ? " (failed)" : e.outcome === "info" ? " (no clear result)" : ""}</strong>
        <p>{e.result}</p>
        <cite>Live test of {host(e.url)}, {day(e.at)}</cite>
      </div>
    );
  }
  return (
    <div>
      {e.quotes.map((q) => <blockquote key={q}>{plainQuote(q)}</blockquote>)}
      <cite>
        <a href={quoteLink(e.url, e.quotes[0] ?? "")} target="_blank" rel="noreferrer">{e.title || host(e.url)}<span className="vh"> (opens in a new tab)</span></a>
        , {host(e.url)}, read {day(e.readAt)}
      </cite>
    </div>
  );
}

export const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function Proof({ ids, evidence }: { ids: string[]; evidence: Evidence[] }) {
  const trust = trustOf(ids, evidence);
  const cited = evidence.filter((e) => ids.includes(e.id));
  const pages = cited.filter((e) => e.kind === "page");
  const tests = cited.filter((e) => e.kind === "test");
  const count = cited.length > 1 ? ` (${cited.length} sources)` : "";
  return (
    <details className="proof">
      <summary><TrustMark trust={trust} /><span>{TRUST_LABEL[trust]}{count}</span></summary>
      <div className="proof-body">
        {!cited.length && <p>None of the pages we read backs this up. It is general advice or an estimate, so check it before you rely on it.</p>}
        {[...pages, ...tests].map((e) => <Source key={e.id} e={e} />)}
      </div>
    </details>
  );
}
