import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { db, json } from "./db";
import type { Guide } from "./schema";

/** Guides shipped with the code, so the library works with no database and no keys. */
let shipped: Map<string, Guide> | undefined;
function shippedGuides(): Map<string, Guide> {
  if (shipped && process.env.NODE_ENV === "production") return shipped;
  const dir = path.join(process.cwd(), "content/guides");
  shipped = new Map(
    readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => JSON.parse(readFileSync(path.join(dir, f), "utf8")) as Guide)
      .map((g) => [g.app.slug, g]),
  );
  return shipped;
}

const newer = (a: Guide | undefined, b: Guide | undefined) => (!a ? b : !b ? a : a.generatedAt >= b.generatedAt ? a : b);

/** A slow or missing database must not take the library down with it. */
async function saved<T>(run: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await Promise.race([run(), new Promise<never>((_, no) => setTimeout(() => no(new Error("too slow")), 5000).unref())]);
  } catch (err) {
    console.error("Database unavailable, showing shipped guides only:", err instanceof Error ? err.message : err);
    return fallback;
  }
}

export async function getGuide(slug: string): Promise<Guide | undefined> {
  const live = await saved(async () => {
    const [row] = await db("select data from guides where slug = $1 order by version desc limit 1", [slug]);
    return row ? json<Guide>(row.data) : undefined;
  }, undefined);
  return newer(live, shippedGuides().get(slug));
}

export async function listGuides(): Promise<Guide[]> {
  const live = await saved(async () => {
    const rows = await db("select distinct on (slug) data from guides order by slug, version desc limit 300");
    return rows.map((r) => json<Guide>(r.data));
  }, []);
  const all = new Map(shippedGuides());
  for (const g of live) all.set(g.app.slug, newer(g, all.get(g.app.slug))!);
  return [...all.values()];
}

export async function saveGuide(guide: Guide, query: typeof db = db): Promise<void> {
  await query(
    `insert into guides (slug, version, data)
     select $1, coalesce(max(version), 0) + 1, $2::jsonb from guides where slug = $1`,
    [guide.app.slug, JSON.stringify(guide)],
  );
}
