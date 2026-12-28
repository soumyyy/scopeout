import type { Metadata } from "next";
import Link from "next/link";
import { TRUST_LABEL, TrustMark } from "@/components/proof";
import { auditedOn, auditRows } from "@/lib/audit";
import { listGuides } from "@/lib/guides";
import type { Trust } from "@/lib/schema";

export const metadata: Metadata = { title: "How we check", description: "How Scopeout's agents work, what each label means, and what a separate check of the library found." };
export const dynamic = "force-dynamic";

const LABELS: [Trust, string][] = [
  ["official", "The quote is on the provider's own site, word for word."],
  ["tested", "We sent a real request to the provider and this is what came back."],
  ["third_party", "The quote is real, but the page belongs to someone else."],
  ["unconfirmed", "General advice or an estimate. Nothing we read backs it up."],
];

export default async function HowWeCheck() {
  const guides = await listGuides();
  const name = (slug: string) => guides.find((g) => g.app.slug === slug)?.app.name ?? slug;
  const slugs = [...new Set(auditRows.map((r) => r.slug))];
  const count = (r: string) => auditRows.filter((x) => x.result === r).length;
  return (
    <div className="prose">
      <div className="run-head"><h1>How we check</h1></div>
      <p style={{ fontSize: "var(--s2)" }}>
        An AI agent can write a confident guide from memory and be wrong. So the agent that reads the web and the agent that writes the
        guide are kept apart, and code checks what passes between them.
      </p>

      <h2>How a guide is made</h2>
      <ol>
        <li><p><b>One agent reads.</b> It searches, opens the provider&rsquo;s pages and saves findings. Each needs a quote. Code looks for that quote on the page and refuses the finding if the wording is not there, or if the finding uses a number the quote does not.</p></li>
        <li><p><b>Code tests.</b> It looks up the provider&rsquo;s published OAuth settings, opens the consent page, sends the token address a made-up app, and checks whether the console needs a sign-in.</p></li>
        <li><p><b>One agent writes.</b> It never sees a web page, only the saved findings and test results. Text hidden in a page to mislead an AI has no direct way in.</p></li>
        <li><p><b>One agent checks.</b> It compares every statement with all the quotes and rewrites or downgrades what they do not support. Each guide lists those corrections.</p></li>
      </ol>

      <h2>What the labels mean</h2>
      <p>Code picks the label from the sources a statement cites. The AI cannot choose its own.</p>
      <dl className="facts-list" style={{ marginTop: "0.6rem" }}>
        {LABELS.map(([t, text]) => (
          <div key={t}><dt style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}><TrustMark trust={t} />{TRUST_LABEL[t]}</dt><dd>{text}</dd></div>
        ))}
      </dl>

      <h2>What we have not done</h2>
      <p>
        We have not signed in to any provider, registered an app or gone through a review. Steps behind a sign-in come from the
        provider&rsquo;s documentation, not from doing them. The work times are our estimates. Waits are the provider&rsquo;s own figures where it gives
        them, and real reviews can take longer.
      </p>

      {auditRows.length > 0 && (
        <>
          <h2>What a separate check found</h2>
          <p>
            A model from another company, which had no part in writing the guides, checked them against the providers&rsquo; live pages. On {new Date(auditedOn).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })} it went
            through {auditRows.length} points in the {slugs.length} library guides. {count("right")} were right, {count("incomplete")} left out a condition or a
            step, {count("wrong")} were wrong, and {count("open")} could not be settled. We went through its findings, overruled one, and fixed the rest.
          </p>
          <p>
            Guides made live have not had this check. Expect their quotes to be real, and expect that some conditions are missing. Open the
            sources before you commit to a date.
          </p>
          {slugs.map((slug) => (
            <section key={slug}>
              <h3><Link href={`/guides/${slug}`}>{name(slug)}</Link></h3>
              <Rows title="Was wrong" rows={auditRows.filter((r) => r.slug === slug && r.result === "wrong")} />
              <Rows title="Was incomplete" rows={auditRows.filter((r) => r.slug === slug && r.result === "incomplete")} />
              <Rows title="Could not settle" rows={auditRows.filter((r) => r.slug === slug && r.result === "open")} />
              <details className="more small">
                <summary><span>{auditRows.filter((r) => r.slug === slug && r.result === "right").length} points that were right</span></summary>
                <ul className="proof-body">
                  {auditRows.filter((r) => r.slug === slug && r.result === "right").map((r) => <li key={r.point}>{r.url ? <a href={r.url} target="_blank" rel="noreferrer">{r.point}</a> : r.point}: {r.guideSaid}</li>)}
                </ul>
              </details>
            </section>
          ))}
        </>
      )}
    </div>
  );
}

function Rows({ title, rows }: { title: string; rows: typeof auditRows }) {
  return rows.map((r) => (
    <div className="item first" key={r.point} style={{ paddingBlock: "0.5rem" }}>
      <p><b>{title}: {r.point}</b></p>
      <p>The guide said: {r.guideSaid}</p>
      <p>The source says: {r.sourceSays} {r.url && <a href={r.url} target="_blank" rel="noreferrer">Open the source</a>}</p>
    </div>
  ));
}
