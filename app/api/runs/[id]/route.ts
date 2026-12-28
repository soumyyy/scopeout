import type { NextRequest } from "next/server";
import { getRun } from "@/lib/runs";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const after = Math.max(0, Number(req.nextUrl.searchParams.get("after")) || 0);
  const run = await getRun(id, after);
  if (!run) return Response.json({ error: "No such run." }, { status: 404 });
  return Response.json(run, { headers: { "Cache-Control": "no-store" } });
}
