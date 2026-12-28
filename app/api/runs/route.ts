import { after, type NextRequest } from "next/server";
import { getGuide } from "@/lib/guides";
import { cleanInput, RunRefused, runPipeline, startRun, visitorKey } from "@/lib/runs";

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  try {
    const origin = req.headers.get("origin");
    if (origin && new URL(origin).host !== req.headers.get("host")) throw new RunRefused("Start guides from this site.", 403);
    const body = (await req.json().catch(() => ({}))) as { app?: unknown; again?: unknown; slug?: unknown };
    const again = body.again === true;
    // Refreshing a guide uses that guide's own website, so nobody can swap another app in under its name.
    const old = again && typeof body.slug === "string" ? await getGuide(body.slug) : undefined;
    const input = old ? old.app.website || old.app.name : cleanInput(body.app);
    const slug = old?.app.slug;
    // Set by the host itself. Headers a visitor can write, such as x-forwarded-for, are not used.
    const ip = req.headers.get("x-real-ip") ?? "local";
    const result = await startRun(input, { visitor: visitorKey(ip), again, slug });
    if ("run" in result && result.created) {
      // Keeps working after the response is sent, so closing the tab does not stop it.
      after(() => runPipeline(result.run, input, again, slug));
    }
    return Response.json(result, { status: "run" in result ? 202 : 200 });
  } catch (err) {
    if (err instanceof RunRefused) return Response.json({ error: err.message }, { status: err.status });
    console.error("Could not start a run:", err);
    return Response.json({ error: "Could not start. Try again in a moment." }, { status: 500 });
  }
}
