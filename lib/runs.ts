import { createHash, randomBytes } from "node:crypto";
import { hasModelKey, MODEL, ModelError, newUsage } from "./agent/model";
import { research, type Problem, type ResearchEvent } from "./agent/research";
import { review, tidy } from "./agent/review";
import { write } from "./agent/write";
import { inCatalog } from "./catalog";
import { db, json, transaction } from "./db";
import { getGuide, saveGuide } from "./guides";
import { slugify, type Correction, type Guide } from "./schema";
import { hasSearchKey } from "./web";

export type RunStage = "start" | "research" | "write" | "check" | "done";
export type RunEvent =
  | ResearchEvent
  | { type: "stage"; data: { stage: RunStage } }
  | { type: "correction"; data: Correction };
export type StoredEvent = RunEvent & { seq: number; at: string };
export type RunView = {
  id: string;
  input: string;
  status: "running" | "done" | "failed";
  stage: RunStage;
  slug: string | null;
  /** Set when another run was already on the same app, so this one points there. */
  joined: string | null;
  problem: Problem | null;
  draft: unknown;
  startedAt: string;
  finishedAt: string | null;
  events: StoredEvent[];
};

const FRESH_FOR_DAYS = 14;
const LOST_AFTER_SECONDS = 60;
const perHour = () => Number(process.env.RUNS_PER_HOUR_PER_VISITOR || 6);
const perDay = () => Number(process.env.RUNS_PER_DAY || 60);

export class RunRefused extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** The address is hashed with the day, so it can limit use but not identify anyone later. */
export const visitorKey = (ip: string) =>
  createHash("sha256").update(`${new Date().toISOString().slice(0, 10)}:${ip}`).digest("hex").slice(0, 24);

export function cleanInput(raw: unknown): string {
  if (typeof raw !== "string") throw new RunRefused("Type an app name or its website.", 400);
  const input = raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (input.length < 2) throw new RunRefused("Type an app name or its website.", 400);
  if (input.length > 120) throw new RunRefused("That is too long. Use just the app name or its website.", 400);
  if (!/[\p{L}\p{N}]/u.test(input)) throw new RunRefused("Type an app name or its website.", 400);
  return input;
}

const inputKey = (input: string) =>
  input.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");

const isFresh = (g: Guide) => Date.now() - Date.parse(g.generatedAt) < FRESH_FOR_DAYS * 86_400_000;

async function closeLostRuns(): Promise<void> {
  const problem: Problem = { kind: "failed", message: "This run stopped before it finished. Start it again.", options: [] };
  await db(
    `update runs set status = 'failed', finished_at = now(), problem = $1::jsonb
     where status = 'running' and heartbeat_at < now() - make_interval(secs => $2)`,
    [JSON.stringify(problem), LOST_AFTER_SECONDS],
  );
}

export async function startRun(input: string, opts: { visitor: string; again: boolean; slug?: string }): Promise<{ guide: string } | { run: string; created: boolean }> {
  if (!opts.again) {
    const existing = await getGuide(slugify(input));
    if (existing) return { guide: existing.app.slug };
    // The same words may have led to a guide under another name before, such as "linear.app" to Linear.
    const [before] = await db("select slug from runs where input_key = $1 and status = 'done' and slug is not null order by finished_at desc limit 1", [inputKey(input)]);
    if (before && (await getGuide(before.slug as string))) return { guide: before.slug as string };
  }
  await closeLostRuns();
  const key = opts.slug ?? inputKey(input);
  const active = async () => (await db("select id from runs where input_key = $1 and status = 'running'", [key]))[0]?.id as string | undefined;
  const same = await active();
  if (same) return { run: same, created: false };

  if (!hasModelKey() || !hasSearchKey()) {
    throw new RunRefused("Live guides are not switched on here yet. The guides in the library still work.", 503);
  }
  const id = randomBytes(9).toString("base64url");
  const created = await transaction(async (query) => {
    // One at a time, so two requests cannot both take the last free place.
    await query("select pg_advisory_xact_lock(7201)");
    const [counts] = await query(
    `select count(*) filter (where visitor = $1 and created_at > now() - interval '1 hour')::int as mine,
            count(*)::int as everyone
     from runs where created_at > now() - interval '1 day'`,
    [opts.visitor],
    );
  if (Number(counts?.mine) >= perHour()) throw new RunRefused(`You can start ${perHour()} guides an hour. Try again later, or open one from the library.`, 429);
  if (Number(counts?.everyone) >= perDay()) throw new RunRefused("Today's limit for new guides is used up. It resets within a day.", 429);

    return query(
    `insert into runs (id, input, input_key, visitor) values ($1, $2, $3, $4)
     on conflict do nothing returning id`,
    [id, input, key, opts.visitor],
    );
  });
  if (created.length) return { run: id, created: true };
  const winner = await active();
  if (!winner) throw new RunRefused("Could not start. Try again.", 503);
  return { run: winner, created: false };
}

export async function getRun(id: string, after = 0): Promise<RunView | null> {
  let [row] = await db("select * from runs where id = $1", [id]);
  if (!row) return null;
  if (row.status === "running" && Date.now() - new Date(row.heartbeat_at as string).getTime() > LOST_AFTER_SECONDS * 1000) {
    await closeLostRuns();
    [row] = await db("select * from runs where id = $1", [id]);
    if (!row) return null;
  }
  const events = await db("select seq, type, data, at from run_events where run_id = $1 and seq > $2 order by seq", [id, after]);
  return {
    id,
    input: row.input as string,
    status: row.status as RunView["status"],
    stage: row.stage as RunStage,
    slug: (row.slug as string | null) ?? null,
    joined: (row.joined as string | null) ?? null,
    problem: row.problem ? json<Problem>(row.problem) : null,
    draft: row.status === "running" && row.draft ? json(row.draft) : null,
    startedAt: new Date(row.created_at as string).toISOString(),
    finishedAt: row.finished_at ? new Date(row.finished_at as string).toISOString() : null,
    events: events.map((e) => ({ seq: Number(e.seq), type: e.type, data: json(e.data), at: new Date(e.at as string).toISOString() }) as StoredEvent),
  };
}

function explain(err: unknown): string {
  if (err instanceof ModelError) {
    if (err.kind === "key") return "The AI key for this site is not working. The guides in the library still work.";
    if (err.kind === "late") return "This took longer than we allow for one guide. Try again. It often finishes the second time.";
    if (err.kind === "busy") return "The AI service is busy. Wait a minute and try again.";
    return "The AI service had a problem. Try again.";
  }
  return "Something went wrong on our side. Try again.";
}

/** The host stops a run at 300 seconds. Each part has to leave room for the ones after it. */
const TIMES = { wrapUp: 110_000, research: 165_000, write: 230_000, check: 280_000 };

export async function runPipeline(id: string, input: string, again: boolean, slug?: string): Promise<Guide | null> {
  const started = Date.now();
  const keep = slug ? ((await getGuide(slug))?.app ?? null) : null;
  const usage = newUsage();
  let seq = 0;
  let chain: Promise<unknown> = Promise.resolve();
  const queue = (text: string, params: unknown[]) => {
    const next = chain.then(() => db(text, params));
    chain = next.catch((err) => console.error("run", id, "could not save progress:", err));
    return next;
  };
  const emit = async (e: RunEvent) => {
    seq += 1;
    await queue("insert into run_events (run_id, seq, type, data) values ($1, $2, $3, $4::jsonb)", [id, seq, e.type, JSON.stringify(e.data)]);
  };
  const stage = async (s: RunStage) => {
    await queue("update runs set stage = $2 where id = $1", [id, s]);
    await emit({ type: "stage", data: { stage: s } });
  };
  const finish = async (status: "done" | "failed", slug: string | null, problem: Problem | null) => {
    await queue(
      `update runs set status = $2, stage = case when $2 = 'done' then 'done' else stage end, slug = $3,
       problem = $4::jsonb, usage = $5::jsonb, draft = null, finished_at = now() where id = $1 and status = 'running'`,
      [id, status, slug, problem ? JSON.stringify(problem) : null, JSON.stringify({ ...usage, model: MODEL, seconds: Math.round((Date.now() - started) / 1000) })],
    );
  };
  const heartbeat = setInterval(() => void queue("update runs set heartbeat_at = now() where id = $1", [id]).catch(() => {}), 10_000);

  try {
    await stage("research");
    const found = await research({
      input,
      usage,
      deadline: started + TIMES.wrapUp,
      until: started + TIMES.research,
      keep,
      emit,
      onApp: async (app) => {
        if (!again) {
          const g = await getGuide(app.slug);
          if (g && isFresh(g)) return "reuse";
        }
        // "Linear" and "linear.app" start as different runs. Only one may go on once both know it is Linear.
        const other = async () => (await db("select id from runs where slug = $1 and status = 'running' and id <> $2", [app.slug, id]))[0]?.id as string | undefined;
        const busy = await other();
        if (busy) return { join: busy };
        try {
          await queue("update runs set slug = $2 where id = $1", [id, app.slug]);
        } catch (err) {
          const winner = await other();
          if (!winner) throw err;
          return { join: winner };
        }
        return "go";
      },
    });
    if ("reuse" in found) {
      await finish("done", found.reuse, null);
      return (await getGuide(found.reuse)) ?? null;
    }
    if ("join" in found) {
      await queue("update runs set status = 'done', stage = 'done', joined = $2, draft = null, finished_at = now() where id = $1", [id, found.join]);
      return null;
    }
    if ("problem" in found) {
      await finish("failed", null, found.problem);
      return null;
    }

    await stage("write");
    const raw = await write({
      research: found,
      usage,
      until: started + TIMES.write,
      onPartial: (d) => void queue("update runs set draft = $2::jsonb where id = $1", [id, JSON.stringify(d)]).catch(() => {}),
    });
    const tidied = tidy(raw, found.app, found.evidence, found.seenUrls);

    await stage("check");
    let final: { draft: Guide["draft"]; corrections: Correction[] } = { draft: tidied, corrections: [] };
    let reviewed = true;
    try {
      final = await review(tidied, found.evidence, usage, started + TIMES.check);
      final.draft = tidy(final.draft, found.app, found.evidence, found.seenUrls);
    } catch (err) {
      console.error("run", id, "review failed:", err);
      reviewed = false;
    }
    for (const c of final.corrections) await emit({ type: "correction", data: c });

    const guide: Guide = {
      app: found.app,
      draft: final.draft,
      evidence: found.evidence,
      corrections: final.corrections,
      reviewed,
      composio: inCatalog(found.app.slug),
      generatedAt: new Date().toISOString(),
      model: MODEL,
      seconds: Math.round((Date.now() - started) / 1000),
      pagesRead: found.pagesRead,
    };
    await chain;
    // Saved together, and only while this run still counts as running, so a run marked as lost cannot publish late.
    const saved = await transaction(async (query) => {
      const open = await query(
        `update runs set status = 'done', stage = 'done', usage = $2::jsonb, draft = null, finished_at = now()
         where id = $1 and status = 'running' returning id`,
        [id, JSON.stringify({ ...usage, model: MODEL, seconds: guide.seconds })],
      );
      if (open.length) await saveGuide(guide, query);
      return open.length > 0;
    });
    return saved ? guide : null;
  } catch (err) {
    console.error("run", id, "failed:", err);
    await finish("failed", null, { kind: "failed", message: explain(err), options: [] }).catch(() => {});
    return null;
  } finally {
    clearInterval(heartbeat);
    await chain;
  }
}
