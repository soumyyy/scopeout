import { STAGES, type Draft, type Route, type RouteId, type Stage, type StageId } from "./schema";

export type Total = {
  workMin: number;
  workMax: number;
  waitMin: number;
  waitMax: number;
  /** True when some wait has no known length, so the total is a floor. */
  open: boolean;
  estimated: boolean;
  /** Things to earn before applying, such as active installs. They take time nobody can state. */
  earn: string[];
};

type Plan = Pick<Draft, "steps">;

export function stagesUpTo(route: Route, target: StageId): Stage[] {
  const end = STAGES.indexOf(target);
  // Getting listed is optional work on top; reaching customers never includes it.
  return route.stages.filter((s) => s.applies && STAGES.indexOf(s.id) <= end);
}

/** Items for one route. One that names a stage this route skips moves to the next stage it does have. */
export function onRoute<T extends { routes: RouteId[]; stage: StageId }>(items: T[], route: Route): T[] {
  const has = route.stages.filter((s) => s.applies).map((s) => s.id);
  const place = (id: StageId) => (has.includes(id) ? id : (has.find((h) => STAGES.indexOf(h) > STAGES.indexOf(id)) ?? has.at(-1) ?? id));
  return items
    .filter((x) => !x.routes.length || x.routes.includes(route.id))
    .map((x) => ({ ...x, stage: place(x.stage) }))
    .sort((a, b) => STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage));
}

export function workFor(draft: Plan, route: Route, stage: StageId): [number, number] {
  return onRoute(draft.steps, route)
    .filter((s) => s.stage === stage)
    .reduce<[number, number]>(([a, b], s) => [a + s.minutes_min, b + s.minutes_max], [0, 0]);
}

export function totalFor(draft: Plan, route: Route, target: StageId): Total {
  const t: Total = { workMin: 0, workMax: 0, waitMin: 0, waitMax: 0, open: false, estimated: false, earn: [] };
  for (const s of stagesUpTo(route, target)) {
    const [min, max] = workFor(draft, route, s.id);
    t.workMin += min;
    t.workMax += max;
    if (s.earn_first) t.earn.push(s.earn_first);
    if (s.wait_basis === "unknown") t.open = true;
    else {
      t.waitMin += s.wait_days_min;
      t.waitMax += s.wait_days_max;
      if (s.wait_basis === "estimate" && s.wait_days_max > 0) t.estimated = true;
    }
  }
  return t;
}

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

function range(min: number, max: number, unit: string): string {
  if (min <= 0) return `Up to ${plural(max, unit)}`;
  return min === max ? plural(max, unit) : `${min} to ${plural(max, unit)}`;
}

export function workText(min: number, max: number): string {
  if (max <= 0) return "No work";
  if (max < 90) {
    const five = (n: number) => Math.max(5, Math.round(n / 5) * 5);
    return range(five(min), five(max), "minute");
  }
  const half = (n: number) => Math.max(0.5, Math.round(n / 30) / 2);
  return range(half(min), half(max), "hour");
}

/** One typical figure reads as "about", a maximum as "up to". Upper ends round up, so a wait never looks shorter than it is. */
export function daysText(min: number, max: number): string {
  if (max <= 0) return "No waiting";
  if (max < 1) return "Under a day";
  const [size, unit] = max > 90 ? [30, "month"] : (max >= 21 && (min <= 0 || min >= 7)) || (max >= 14 && max % 7 === 0 && min % 7 === 0) ? [7, "week"] : [1, "day"];
  const hi = Math.ceil(max / size);
  const lo = min <= 0 ? 0 : Math.max(1, Math.floor(min / size));
  return min === max ? `About ${plural(hi, unit)}` : range(lo, hi, unit);
}

export function waitText(t: Total): string {
  if (t.open) return t.waitMax > 0 ? `${daysText(t.waitMin, t.waitMax)}, plus a wait with no published length` : "No published time";
  return daysText(t.waitMin, t.waitMax);
}

/**
 * Position on the shared scale, 0 to 1. A square root keeps an hour visible next to three months while
 * still showing that waiting, not work, is where the time goes. A log scale made the two look equal.
 */
const LONGEST = 120 * 1440;
export const place = (minutes: number) => Math.min(1, Math.sqrt(Math.max(0, minutes) / LONGEST));
export const TICKS = [
  { label: "1 day", at: place(1440) },
  { label: "1 week", at: place(7 * 1440) },
  { label: "1 month", at: place(30 * 1440) },
  { label: "3 months", at: place(90 * 1440) },
];

export const DIFFICULTY = { easy: "Easy", moderate: "Some paperwork", hard: "Hard", gated: "Provider decides" } as const;

export const STAGE_LABEL: Record<StageId, string> = {
  build: "My own account",
  testers: "Invited testers",
  customers: "Any customer",
  listed: "Marketplace listing",
};

/** The answer in two parts: the big figure, and what it leaves out. */
export function answer(t: Total): { main: string; sub: string } {
  const work = workText(t.workMin, t.workMax);
  const plusWork = t.workMax > 0 ? `plus ${lower(work)} of work` : "and no work from you";
  if (t.open) return { main: "No published time", sub: `for the wait, ${plusWork}` };
  if (t.waitMax <= 0) return { main: work, sub: "of work, no waiting" };
  return { main: daysText(t.waitMin, t.waitMax), sub: `of waiting, ${plusWork}` };
}

/** Joins a sentence onto another, leaving names such as "Google" or "LinkedIn" as they are. */
const PLAIN = /^(a|an|about|any|all|anyone|commercial|early|every|external|first|get|internal|invited|limited|more|no|not|only|other|own|pay|paying|pilot|reach|the|under|unlisted|up|wait|you|your|post|read|send|manage|create|connect|use|have)\b/i;
export const lower = (s: string) => (PLAIN.test(s) || /^\d/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/** The stage to show when the one asked for does not exist for this provider. */
export function targetFor(route: Route, asked: StageId): StageId {
  const applied = route.stages.filter((s) => s.applies).map((s) => s.id);
  if (applied.includes(asked)) return asked;
  return applied.filter((id) => STAGES.indexOf(id) < STAGES.indexOf(asked)).pop() ?? applied[0] ?? asked;
}

export const BASIS: Record<Stage["wait_basis"], string> = {
  none: "",
  provider_states: "The provider's own figure for one round of review. Being sent back for changes adds more.",
  third_party: "Reported by others, not by the provider.",
  estimate: "Our estimate. The provider does not state it.",
  unknown: "The provider does not publish how long this takes.",
};

/** For the comparison list, where the wait always comes first and the work second. */
export function shortAnswer(t: Total): { main: string; sub: string } {
  const sub = t.workMax > 0 ? `${workText(t.workMin, t.workMax)} of work` : "No work";
  if (t.open) return { main: "Wait not published", sub };
  if (t.waitMax <= 0) return { main: "No waiting", sub };
  return { main: `${daysText(t.waitMin, t.waitMax)} waiting`, sub };
}
