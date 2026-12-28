"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useReducer, useRef, useState } from "react";
import type { RunStage, RunView as Run, StoredEvent } from "@/lib/runs";
import type { Draft, Evidence } from "@/lib/schema";
import { Copy } from "./copy";
import { Source } from "./proof";
import { SearchBox } from "./search-box";
import { useStart } from "./start";

const PHASES: { id: RunStage; label: string; about: string }[] = [
  { id: "research", label: "Read and test", about: "Reads the provider's pages and tests its OAuth addresses" },
  { id: "write", label: "Write", about: "Writes the guide from the findings only" },
  { id: "check", label: "Check", about: "A second agent compares each statement with its quotes" },
];

function merge(a: Run, b: Run): Run {
  const last = a.events.at(-1)?.seq ?? 0;
  return { ...b, events: [...a.events, ...b.events.filter((e) => e.seq > last)] };
}

const host = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0];

/** The words that matter in a search, without the operators the agent adds for the search engine. */
const words = (q: string) => q.replace(/\bsite:\S+/g, "").replace(/\bOR\b|["()]/g, " ").replace(/\s+/g, " ").trim() || q;

function doing(run: Run): string {
  if (run.status === "done") return "Done. Opening the guide.";
  if (run.stage === "write") return "Writing the guide from what was found.";
  if (run.stage === "check") return "Comparing every statement with its quotes.";
  const last = run.events.findLast((e) => e.type !== "stage");
  if (!last) return "Starting with a web search.";
  switch (last.type) {
    case "app": return `Found it: ${last.data.name}, ${last.data.about.charAt(0).toLowerCase()}${last.data.about.slice(1)}.`;
    case "search": return `Searched for “${words(last.data.query)}”.`;
    case "read": return last.data.pages.length
      ? `Read ${last.data.pages.length} ${last.data.pages.length === 1 ? "page" : "pages"} on ${[...new Set(last.data.pages.map((p) => host(p.url)))].join(", ")}.`
      : "Some pages would not load. Trying others.";
    case "found": return "Saving findings with their quotes.";
    case "rejected": return "Threw out a finding its quote did not support.";
    case "test": return `Tested the ${last.data.name.toLowerCase()}.`;
    default: return "Working.";
  }
}

export function RunView({ first, ready }: { first: Run; ready: { slug: string; name: string }[] }) {
  const router = useRouter();
  const [run, add] = useReducer(merge, first);
  const [offline, setOffline] = useState(false);
  const [gone, setGone] = useState(false);
  const after = useRef(0);
  after.current = run.events.at(-1)?.seq ?? 0;

  useEffect(() => {
    if (run.status !== "running" || gone) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    let misses = 0;
    const poll = async () => {
      try {
        const res = await fetch(`/api/runs/${run.id}?after=${after.current}`, { cache: "no-store" });
        if (res.status === 404) return setGone(true);
        if (!res.ok) throw new Error();
        const next = (await res.json()) as Run;
        misses = 0;
        if (stop) return;
        setOffline(false);
        add(next);
      } catch {
        misses += 1;
        if (!stop && misses > 1) setOffline(true);
      }
      if (!stop) timer = setTimeout(poll, document.hidden ? 5000 : Math.min(1500 * 2 ** misses, 12_000));
    };
    timer = setTimeout(poll, 800);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [run.id, run.status, gone]);

  useEffect(() => {
    if (run.joined) window.location.replace(`/runs/${run.joined}`);
    else if (run.status === "done" && run.slug) router.replace(`/guides/${run.slug}`);
  }, [run.status, run.slug, run.joined, router]);

  const app = run.events.find((e) => e.type === "app")?.data;
  const name = app?.name ?? run.input;
  if (run.status === "failed" || gone) return <Ended run={run} name={name} ready={ready} />;

  const at = run.status === "done" ? 3 : Math.max(0, PHASES.findIndex((p) => p.id === run.stage));
  const found = run.events.filter((e): e is StoredEvent & { type: "found" | "test" } => e.type === "found" || e.type === "test").reverse();
  const pages = [...new Map(run.events.flatMap((e) => (e.type === "read" ? e.data.pages : [])).map((p) => [p.url, p])).values()].reverse();
  const searches = run.events.flatMap((e) => (e.type === "search" ? [words(e.data.query)] : [])).reverse();
  const refused = run.events.filter((e) => e.type === "rejected");
  const draft = run.draft as Partial<Draft> | null;

  return (
    <>
      <Link className="crumb" href="/">All guides</Link>
      <div className="run-head"><h1>Researching {name}</h1></div>
      <section className="sign" aria-label="Progress">
        <ol className="phases">
          {PHASES.map((p, i) => (
            <li key={p.id} className={i < at ? "past" : i === at ? "now" : ""} aria-current={i === at ? "step" : undefined}>
              <b>{p.label}{i < at && <span className="vh"> (done)</span>}</b>
              <span className="small soft">{p.about}</span>
            </li>
          ))}
        </ol>
        <p className="doing" role="status">{offline ? "Connection lost. The agents are still working. Trying to reconnect." : doing(run)}</p>
        <Clock from={run.startedAt} />
      </section>

      <div className="cols">
        <div>
          {draft?.headline && (
            <section className="sec" aria-labelledby="draft-h">
              <h2 id="draft-h">Draft so far</h2>
              <p className="intro">Not checked yet, so it may still change.</p>
              <p style={{ fontSize: "var(--s2)" }}>{draft.headline}</p>
              {!!draft.steps?.length && (
                <ol className="steps">
                  {draft.steps.filter((s) => s?.title).map((s, i) => <li className="step" key={i} style={{ paddingBlock: "0.5rem" }}><b style={{ paddingLeft: "0.6rem" }}>{i + 1}</b><span>{s.title}</span></li>)}
                </ol>
              )}
            </section>
          )}
          {!found.length && searches.length > 0 && (
            <section className="sec" aria-labelledby="looking-h">
              <h2 id="looking-h">{pages.length ? "Reading" : "Searching"}</h2>
              <ul className="found">
                {pages.length
                  ? pages.map((p) => <li key={p.url} className="fresh"><a href={p.url} target="_blank" rel="noreferrer">{p.title || p.url}</a> <span className="muted small">{host(p.url)}</span></li>)
                  : searches.map((q, i) => <li key={`${q}-${searches.length - i}`} className="fresh">{q}</li>)}
              </ul>
            </section>
          )}
          <section className="sec" aria-labelledby="found-h">
            <h2 id="found-h">{found.length ? `Found so far: ${found.length}` : "Findings"}</h2>
            <p className="intro">{found.length ? "Newest first. Each quote was matched against the page before it was saved." : "Findings appear here with their quotes, usually within a minute."}</p>
            <ul className="found">
              {found.map((e) => (
                <li key={e.seq} className="fresh small">
                  <Finding e={e.data} />
                </li>
              ))}
            </ul>
          </section>
        </div>
        <aside className="rail" aria-label="About this run">
          <div>
            <h2>You can close this page</h2>
            <p className="small muted" style={{ marginBottom: "0.7rem" }}>The agents keep working. Come back with this link.</p>
            <Copy label="Copy link" text={() => window.location.href} />
          </div>
          {found.length > 0 && pages.length > 0 && (
            <details className="more small">
              <summary><span>{pages.length} pages read</span></summary>
              <ul className="proof-body">{pages.map((p) => <li key={p.url}><a href={p.url} target="_blank" rel="noreferrer">{p.title || p.url}</a></li>)}</ul>
            </details>
          )}
          {refused.length > 0 && (
            <details className="more small">
              <summary><span>{refused.length} thrown out</span></summary>
              <div className="proof-body">
                {refused.map((e) => e.type === "rejected" && <div key={e.seq}><p>{e.data.claim}</p><cite className="muted" style={{ fontStyle: "normal" }}>{e.data.reason}</cite></div>)}
              </div>
            </details>
          )}
        </aside>
      </div>
    </>
  );
}

function Finding({ e }: { e: Evidence }) {
  if (e.kind === "test") return <div className="proof-body" style={{ marginTop: 0 }}><Source e={e} /></div>;
  return (
    <>
      <p style={{ fontSize: "1rem", fontWeight: 600, marginBottom: "0.4rem" }}>{e.claim}</p>
      <div className="proof-body"><Source e={e} /></div>
    </>
  );
}

function Clock({ from }: { from: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = now === null ? 0 : Math.max(0, Math.round((now - Date.parse(from)) / 1000));
  return (
    <p className="small soft">
      <span role="timer" aria-live="off">{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</span> so far. {s > 270 ? "Taking longer than usual." : "Most guides take three to four minutes."}
    </p>
  );
}

function Ended({ run, name, ready }: { run: Run; name: string; ready: { slug: string; name: string }[] }) {
  const { start, busy, error } = useStart();
  const p = run.problem;
  const kind = p?.kind ?? "failed";
  const title = {
    ambiguous: `Which ${run.input} do you mean?`,
    not_found: `We could not find “${run.input}”`,
    no_oauth: `${name} has no OAuth app to set up`,
    failed: `The ${name} guide was not finished`,
  }[kind];
  const found = run.events.filter((e) => e.type === "found");
  return (
    <>
      <Link className="crumb" href="/">All guides</Link>
      <div className="run-head">
        <h1>{title}</h1>
        <p style={{ marginTop: "0.9rem", maxWidth: "42rem", fontSize: "var(--s2)" }}>{p?.message ?? "This run is no longer stored. Start it again."}</p>
        <div className="choices">
          {kind === "ambiguous" && p?.options.map((o) => <button key={o} type="button" className="btn main" disabled={busy} onClick={() => start(o)}>{o}</button>)}
          {kind === "failed" && <button type="button" className="btn main" disabled={busy} onClick={() => start(run.input, true)}>{busy ? "Starting" : "Try again"}</button>}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <h2 style={{ fontSize: "var(--s2)", marginBottom: "0.7rem" }}>{kind === "not_found" ? "Try its website address" : "Look up another app"}</h2>
      <SearchBox ready={ready} label="App name or website" />
      {found.length > 0 && (
        <section className="sec">
          <h2>What was found before it stopped</h2>
          <ul className="found">{found.map((e) => e.type === "found" && <li key={e.seq} className="small"><Finding e={e.data} /></li>)}</ul>
        </section>
      )}
    </>
  );
}
