"use client";

import Link from "next/link";
import { useState } from "react";
import { STAGES, type Draft, type Route, type StageId } from "@/lib/schema";
import { DIFFICULTY, lower, STAGE_LABEL, totalFor, shortAnswer } from "@/lib/time";
import { StagePicker } from "./stage-picker";
import { BarKey, Ticks, TimeBar } from "./time-bar";

export type BoardApp = { slug: string; name: string; routes: Route[]; steps: Draft["steps"] };

export function Board({ apps }: { apps: BoardApp[] }) {
  const [stage, setStage] = useState<StageId>("customers");
  const rows = apps
    .map((app) => {
      const route = app.routes[0]!;
      const applies = route.stages.some((s) => s.id === stage && s.applies);
      const total = totalFor(app, route, stage);
      return { app, route, applies, total, order: (applies ? 0 : 1e12) + (total.open ? 1e9 : 0) + total.waitMax * 1440 + total.workMax };
    })
    .sort((a, b) => a.order - b.order);

  return (
    <section className="sign" aria-labelledby="board-title">
      <h2 id="board-title" className="vh">Compare apps</h2>
      <StagePicker value={stage} options={STAGES} onChange={setStage} />
      <div className="rows">
        <div className="axis"><Ticks /></div>
        <ul aria-label={`Time to reach: ${STAGE_LABEL[stage]}`}>
          {rows.map(({ app, route, applies, total }) => {
            const a = shortAnswer(total);
            return (
              <li className="row" key={app.slug}>
                <div>
                  <Link className="name" href={`/guides/${app.slug}${stage === "customers" ? "" : `?for=${stage}`}`}>{app.name}</Link>
                  <div className="small soft">{app.routes.length > 1 ? `${route.name}. ` : ""}{DIFFICULTY[route.difficulty]}</div>
                </div>
                <div className="chart">
                  {applies ? <TimeBar total={total} /> : <div className="small soft">{NO_STAGE[stage]}</div>}
                  {applies && app.routes.slice(1).filter((r) => r.stages.some((s) => s.id === stage && s.applies)).map((r) => (
                    <Link className="other small" key={r.id} href={`/guides/${app.slug}?need=${r.id}${stage === "customers" ? "" : `&for=${stage}`}`}>
                      {r.name}: {lower(shortAnswer(totalFor(app, r, stage)).main)}
                    </Link>
                  ))}
                </div>
                <div className="time">
                  {applies && (
                    <>
                      <div className="big">{a.main}</div>
                      <div className="small soft">{a.sub}</div>
                      {total.earn.map((e) => <div className="small soft" key={e}>First: {e}</div>)}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <BarKey />
      </div>
    </section>
  );
}

const NO_STAGE: Record<StageId, string> = {
  build: "No separate step for this",
  testers: "No separate tester stage",
  customers: "Not open to any customer",
  listed: "No separate listing",
};
