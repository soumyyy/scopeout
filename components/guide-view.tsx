"use client";

import Link from "next/link";
import { Fragment, useEffect, useState } from "react";
import { agentBrief, toMarkdown } from "@/lib/markdown";
import { plainQuote } from "@/lib/quote";
import { trustOf, type Draft, type Guide, type RouteId, type StageId } from "@/lib/schema";
import { answer, BASIS, daysText, DIFFICULTY, lower, onRoute, STAGE_LABEL, stagesUpTo, targetFor, totalFor, workText } from "@/lib/time";
import { Copy } from "./copy";
import { day, Proof, Source, TRUST_LABEL, TrustMark } from "./proof";
import { Picker, StagePicker } from "./stage-picker";
import { useStart } from "./start";
import { BarKey, Ticks, TimeBar } from "./time-bar";

const STALE_DAYS = 14;
const GATE = { none: "No approval", review: "Needs review", strict_review: "Strict review", partner_only: "Partners only", unknown: "Not known" } as const;
const IMPACT = { blocks_launch: ["blocks", "Can block your launch"], costs_time: ["costs", "Costs time"], good_to_know: ["", "Good to know"] } as const;

export function GuideView({ guide, asked, need, audited }: { guide: Guide; asked: StageId; need: RouteId; audited: number }) {
  const { app, draft: d, evidence, corrections } = guide;
  const [routeId, setRoute] = useState<RouteId>(() => (d.routes.some((r) => r.id === need) ? need : "a"));
  const route = d.routes.find((r) => r.id === routeId) ?? d.routes[0]!;
  const [wanted, setWanted] = useState(asked);
  const target = targetFor(route, wanted);
  const [done, toggle] = useDone(`${app.slug}:${guide.generatedAt}`);
  const { start, busy, error } = useStart();

  const choices = route.stages.filter((s) => s.applies).map((s) => s.id);
  const path = stagesUpTo(route, target);
  const total = totalFor(d, route, target);
  const a = answer(total);
  // The least certain wait on the way decides how the whole figure is described.
  const basis = (["unknown", "estimate", "third_party", "provider_states"] as const).find((b) => path.some((s) => s.wait_basis === b));
  const goal = path.at(-1);
  const inPath = (x: { stage: StageId }) => path.some((p) => p.id === x.stage);
  const allSteps = onRoute(d.steps, route);
  const steps = allSteps.filter(inPath);
  const later = allSteps.length - steps.length;
  const needs = onRoute(d.requirements, route).filter(inPath);
  const catches = d.catches.filter((c) => !c.routes.length || c.routes.includes(route.id));
  const tests = evidence.filter((e) => e.kind === "test");
  const pages = evidence.filter((e) => e.kind === "page");
  const age = Math.floor((Date.now() - Date.parse(guide.generatedAt)) / 86_400_000);

  // Kept in the address, so a shared link opens on the same answer.
  function remember(key: "for" | "need", value: string, usual: string) {
    const url = new URL(window.location.href);
    if (value === usual) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
    window.history.replaceState(null, "", url);
  }

  const settings: [string, string][] = [
    ["Create the app", d.oauth.console_url],
    ["Authorize URL", d.oauth.authorize_url],
    ["Token URL", d.oauth.token_url],
    ["PKCE", d.oauth.pkce],
    ["Token lifetime", d.oauth.token_lifetime],
    ["Redirect rules", d.oauth.redirect_rules],
  ];
  const sections: [string, string, boolean][] = [
    ["sooner", "Ways to get there sooner", target !== "build" && d.shortcuts.length > 0],
    ["steps", "Steps", true],
    ["catches", "What catches people out", catches.length > 0],
    ["needs", "What you need", needs.length > 0],
    ["permissions", "Permissions", d.scopes.length > 0],
    ["settings", "OAuth settings", true],
    ["unknown", "What we could not confirm", d.unknowns.length > 0],
    ["ask", "Ask the provider", !!d.support.email_body],
    ["checked", "How this was checked", true],
  ];
  let n = 0;

  return (
    <>
      <Link className="crumb" href="/">All guides</Link>
      <div className="guide-head">
        <h1>Getting your {app.name} OAuth app approved</h1>
        <p className="lede">{d.headline}</p>
        <p className="muted" style={{ marginTop: "0.5rem" }}>
          {app.about.replace(/\.$/, "")}{app.website && <> (<a href={app.website} target="_blank" rel="noreferrer">{new URL(app.website).hostname.replace(/^www\./, "")}</a>)</>}. Not the one you meant? Search with its website.
        </p>
        <div className="facts">
          <span>Checked {day(guide.generatedAt)}</span>
          <span>{guide.pagesRead} pages read</span>
          <span>{tests.length} live tests</span>
          <button type="button" className="linkish" disabled={busy} onClick={() => start(app.name, true, app.slug)}>{busy ? "Starting" : "Check again"}</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </div>

      {!guide.reviewed && (
        <p className="note warn"><b>Not cross-checked.</b> The second agent did not finish on this guide, so mistakes it would have caught may still be here. Check it again, or open the sources before relying on it.</p>
      )}

      <section className="sign" aria-labelledby="answer">
        <div className="pickers">
          {d.routes.length > 1 && (
            <Picker
              name="route" legend="What does your agent need?" value={route.id}
              options={d.routes.map((r) => [r.id, r.name] as const)}
              onChange={(id) => { setRoute(id); remember("need", id, "a"); }}
            />
          )}
          <StagePicker value={target} options={choices} onChange={(id) => { setWanted(id); remember("for", id, "customers"); }} />
        </div>
        {d.routes.length > 1 && <p className="about">{route.about}</p>}
        <div className="answer" aria-live="polite" aria-atomic="true">
          <h2 id="answer" className="vh">Time to reach: {STAGE_LABEL[target]}</h2>
          <div className="huge">{a.main}</div>
          <div className="and">{a.sub}</div>
          {total.earn.map((e) => <div className="and" key={e}>Before you can apply: {lower(e)}</div>)}
          {basis && <div className="soft">{BASIS[basis]}</div>}
        </div>
        <div className="scale">
          <Ticks />
          <TimeBar total={total} />
          <BarKey />
        </div>
        {goal && (
          <div className="gate">
            <p>{goal.gate}</p>
            {goal.who && <p className="soft">Who can connect then: {lower(goal.who)}</p>}
            <Proof ids={goal.evidence} evidence={evidence} />
          </div>
        )}
      </section>

      {guide.composio?.managed && (
        <p className="note">
          Composio already runs an OAuth app for {app.name}, so your users can connect through it while your own app is in review.{" "}
          <a href={`https://docs.composio.dev/toolkits/${guide.composio.id}`} target="_blank" rel="noreferrer">See the {app.name} toolkit</a>
        </p>
      )}
      {age > STALE_DAYS && <p className="note warn">This guide is {age} days old. Rules change, so check it again before you plan around it.</p>}

      <div className="cols">
        <div>
          <p>{d.summary}</p>
          <p className="muted" style={{ marginTop: "0.6rem" }}><b>{DIFFICULTY[route.difficulty]}.</b> {route.difficulty_reason}</p>

          {target !== "build" && d.shortcuts.length > 0 && (
            <section className="sec" id="sooner" aria-labelledby="sooner-h">
              <h2 id="sooner-h">Ways to get there sooner</h2>
              {d.shortcuts.map((s, i) => (
                <div className={i ? "item" : "item first"} key={s.title}>
                  <h3>{s.title}</h3>
                  <p>{s.detail}</p>
                  <Proof ids={s.evidence} evidence={evidence} />
                </div>
              ))}
            </section>
          )}

          <section className="sec" id="steps" aria-labelledby="steps-h">
            <h2 id="steps-h">Steps</h2>
            <p className="intro">
              {steps.filter((_, i) => done.has(stepKey(steps[i]!))).length} of {steps.length} done. Ticks are saved in this browser.
            </p>
            {path.map((stage) => {
              const mine = steps.filter((s) => s.stage === stage.id);
              const waits = stage.wait_basis !== "none";
              return (
                <div className="leg" key={stage.id}>
                  <h3>{STAGE_LABEL[stage.id]}</h3>
                  <p>{stage.gate}</p>
                  {stage.earn_first && (
                    <div className="pause">
                      <div><strong>First reach: {lower(stage.earn_first)}</strong><p>You need this before you can apply. How long it takes depends on you.</p></div>
                    </div>
                  )}
                  <ol className="steps" start={n + 1}>
                    {mine.map((s) => {
                      n += 1;
                      const key = stepKey(s);
                      return (
                        <li key={key} className={done.has(key) ? "step done" : "step"}>
                          <label className="tick">
                            <input type="checkbox" checked={done.has(key)} onChange={() => toggle(key)} aria-label={`Step ${n} done: ${s.title}`} />
                            <span aria-hidden="true">{done.has(key) ? "✓" : n}</span>
                          </label>
                          <div>
                            <h4>{s.title}</h4>
                            <div className="meta">
                              <b>{s.owner === "agent" ? "Your agent can do this" : "You do this"}</b>
                              <span>{workText(s.minutes_min, s.minutes_max)}</span>
                              {s.link && <a href={s.link} target="_blank" rel="noreferrer">Open the page<span className="vh"> for {s.title} (opens in a new tab)</span></a>}
                            </div>
                            <p>{s.detail}</p>
                            {s.paste && <Copyable text={s.paste} />}
                            {s.if_stuck && <p className="stuck"><b>If you get stuck:</b> {s.if_stuck}</p>}
                            <Proof ids={s.evidence} evidence={evidence} />
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                  {waits && (
                    <div className="pause">
                      <div>
                        <strong>{stage.wait_basis === "unknown" ? "Then wait. No published time" : `Then wait: ${lower(daysText(stage.wait_days_min, stage.wait_days_max))}`}</strong>
                        <p>{BASIS[stage.wait_basis]}</p>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {later > 0 && (
              <p className="muted" style={{ marginTop: "1.25rem" }}>
                {later} more {later === 1 ? "step" : "steps"} if you also want: {choices.filter((c) => !path.some((p) => p.id === c)).map((c) => lower(STAGE_LABEL[c])).join(", ")}. Choose it at the top to see them.
              </p>
            )}
          </section>

          {catches.length > 0 && (
            <section className="sec" id="catches" aria-labelledby="catches-h">
              <h2 id="catches-h">What catches people out</h2>
              {catches.map((c, i) => (
                <div className={i ? "item" : "item first"} key={c.title}>
                  <h3>{c.title}</h3>
                  <div className="small"><span className={IMPACT[c.impact][0] || "muted"}>{IMPACT[c.impact][1]}</span></div>
                  <p>{c.detail}</p>
                  <Proof ids={c.evidence} evidence={evidence} />
                </div>
              ))}
            </section>
          )}

          {needs.length > 0 && (
            <section className="sec" id="needs" aria-labelledby="needs-h">
              <h2 id="needs-h">What you need</h2>
              {needs.map((r, i) => (
                <div className={i ? "item" : "item first"} key={r.title}>
                  <h3>{r.title}</h3>
                  {path.length > 1 && <div className="small muted">For: {lower(STAGE_LABEL[r.stage])}</div>}
                  <p>{r.detail}</p>
                  <Proof ids={r.evidence} evidence={evidence} />
                </div>
              ))}
            </section>
          )}

          {d.scopes.length > 0 && (
            <section className="sec" id="permissions" aria-labelledby="permissions-h">
              <h2 id="permissions-h">Permissions</h2>
              <p className="intro">Ask for the fewest that work. Each extra one can add review time.</p>
              <table className="table">
                <thead><tr><th scope="col">Permission</th><th scope="col">What it allows</th><th scope="col">Approval</th></tr></thead>
                <tbody>
                  {d.scopes.map((s) => (
                    <tr key={s.scope}>
                      <td><code>{s.scope}</code></td>
                      <td>{s.allows}<Proof ids={s.evidence} evidence={evidence} /></td>
                      <td>{GATE[s.gate]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <section className="sec" id="settings" aria-labelledby="settings-h">
            <h2 id="settings-h">OAuth settings</h2>
            <dl className="facts-list">
              {settings.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    {!value ? <span className="muted">Not found</span>
                      : label === "Create the app" ? <a href={value} target="_blank" rel="noreferrer">{value}</a>
                      : value.startsWith("https://") ? <><code>{value}</code> <Copy text={value} label="Copy" className="linkish small" /></>
                      : value}
                  </dd>
                </div>
              ))}
            </dl>
            <Proof ids={d.oauth.evidence} evidence={evidence} />
          </section>

          {d.unknowns.length > 0 && (
            <section className="sec" id="unknown" aria-labelledby="unknown-h">
              <h2 id="unknown-h">What we could not confirm</h2>
              <p className="intro">We looked and found no clear answer. Settle these before you promise anyone a date.</p>
              {d.unknowns.map((u, i) => (
                <div className={i ? "item" : "item first"} key={u.question}>
                  <h3>{u.question}</h3>
                  <p>{u.why_it_matters}</p>
                  <p><b>How to find out:</b> {u.how_to_find_out}</p>
                </div>
              ))}
            </section>
          )}

          {d.support.email_body && (
            <section className="sec" id="ask" aria-labelledby="ask-h">
              <h2 id="ask-h">Ask the provider</h2>
              <p>{d.support.where} {d.support.url && <a href={d.support.url} target="_blank" rel="noreferrer">Open the contact page</a>}</p>
              <Copyable text={`Subject: ${d.support.email_subject}\n\n${d.support.email_body}`} />
              <Proof ids={d.support.evidence} evidence={evidence} />
            </section>
          )}

          <section className="sec" id="checked" aria-labelledby="checked-h">
            <h2 id="checked-h">How this was checked</h2>
            <p className="intro">
              Agents wrote this in {Math.max(1, Math.round(guide.seconds / 60))} minutes on {day(guide.generatedAt)} using {guide.model}. <Link href="/how-we-check">How we check</Link>
            </p>
            <p>
              {audited
                ? `This guide then had a separate check of ${audited} points against the live pages, and what it found has been fixed.`
                : "This guide has not had the separate check our library guides had, so conditions may be missing. Open the sources before you commit to a date."}
            </p>
            <h3 style={{ marginTop: "1rem" }}>Live tests</h3>
            <p className="muted">Real requests from a made-up app. We have no account with {app.name} and registered nothing.</p>
            <div className="proof-body small" style={{ marginTop: "0.6rem" }}>{tests.length ? tests.map((e) => <Source key={e.id} e={e} />) : <p>No live test could be run.</p>}</div>

            {corrections.length > 0 && (
              <details className="more">
                <summary><span>{corrections.length} {corrections.length === 1 ? "correction" : "corrections"} made after it was written</span></summary>
                <div className="proof-body small">
                  {corrections.map((c, i) => (
                    <div key={i}>
                      <strong>{c.where}</strong>
                      {c.before && <p><b>Was:</b> {c.before}</p>}
                      {c.after && <p><b>Now:</b> {c.after}</p>}
                      <p><b>Why:</b> {c.reason}</p>
                    </div>
                  ))}
                </div>
              </details>
            )}
            <details className="more">
              <summary><span>All {pages.length} findings and their quotes</span></summary>
              <div className="proof-body small">{pages.map((e) => e.kind === "page" && <Fragment key={e.id}><div><strong>{plainQuote(e.claim)}</strong><Source e={e} /></div></Fragment>)}</div>
            </details>
          </section>
        </div>

        <aside className="rail" aria-label="Guide tools">
          <div className="acts">
            <Copy className="btn main" label="Copy brief for your agent" text={() => agentBrief(guide, window.location.origin, route.id)} />
            <Copy label="Copy link" text={() => window.location.href} />
            <Copy label="Copy as Markdown" text={() => toMarkdown(guide, window.location.origin)} />
          </div>
          <nav aria-label="On this page">
            <h2>On this page</h2>
            {sections.filter(([, , show]) => show).map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
          </nav>
          <Labels guide={guide} />
        </aside>
      </div>
    </>
  );
}

/** How much of this guide rests on what, at a glance. */
function Labels({ guide }: { guide: Guide }) {
  const { draft: d, evidence } = guide;
  const all = [...d.steps, ...d.shortcuts, ...d.catches, ...d.requirements, ...d.scopes].map((x) => trustOf(x.evidence, evidence));
  return (
    <nav aria-label="What this guide rests on" className="small">
      <h2>What this rests on</h2>
      <ul>
        {(["official", "tested", "third_party", "unconfirmed"] as const).map((t) => {
          const count = all.filter((x) => x === t).length;
          return count ? <li key={t} className="proof" style={{ display: "flex", gap: "0.45rem", alignItems: "center" }}><TrustMark trust={t} />{TRUST_LABEL[t]}: {count}</li> : null;
        })}
      </ul>
    </nav>
  );
}

function Copyable({ text }: { text: string }) {
  return (
    <div className="copyable">
      <pre>{text}</pre>
      <Copy text={text} label="Copy" className="linkish" />
    </div>
  );
}

const stepKey = (s: Draft["steps"][number]) => s.title;

function useDone(id: string): [Set<string>, (key: string) => void] {
  const key = `scopeout:${id}`;
  const [done, setDone] = useState<Set<string>>(new Set());
  useEffect(() => {
    try {
      setDone(new Set(JSON.parse(localStorage.getItem(key) ?? "[]") as string[]));
    } catch {
      // Private window: ticks last until the page closes.
    }
  }, [key]);
  return [done, (k) => {
    const next = new Set(done);
    if (!next.delete(k)) next.add(k);
    setDone(next);
    try {
      localStorage.setItem(key, JSON.stringify([...next]));
    } catch {
      // Same as above.
    }
  }];
}
