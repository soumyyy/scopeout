import { place, TICKS, type Total } from "@/lib/time";

const pct = (n: number) => `${(n * 100).toFixed(2)}%`;

/** Work is solid, waiting is hatched, and a wait nobody has published fades out instead of ending. */
export function TimeBar({ total }: { total: Total }) {
  const work = place(total.workMax);
  const end = place(total.workMax + total.waitMax * 1440);
  const tail = Math.min(0.9, Math.max(work, end));
  const unknown = total.open || total.earn.length > 0;
  return (
    <div className="bar" aria-hidden="true">
      {TICKS.map((t) => <i key={t.label} className="grid" style={{ left: pct(t.at) }} />)}
      <i className="work" style={{ left: 0, width: pct(work) }} />
      <i className="wait" style={{ left: pct(work), width: pct(Math.max(0, end - work)), visibility: total.waitMax > 0 ? "visible" : "hidden" }} />
      {unknown && <i className="open" style={{ left: pct(tail), width: pct(1 - tail) }} />}
    </div>
  );
}

export function Ticks() {
  return (
    <div className="ticks" aria-hidden="true">
      {TICKS.map((t) => <span key={t.label} style={{ left: pct(t.at) }}>{t.label}</span>)}
    </div>
  );
}

export function BarKey() {
  return (
    <ul className="key">
      <li><span className="bar" aria-hidden="true"><i className="work" /></span>Your work</li>
      <li><span className="bar" aria-hidden="true"><i className="wait" /></span>Waiting on the provider</li>
      <li><span className="bar" aria-hidden="true"><i className="open" /></span>Length not known</li>
    </ul>
  );
}
