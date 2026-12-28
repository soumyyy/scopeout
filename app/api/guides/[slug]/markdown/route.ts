import { getGuide } from "@/lib/guides";
import { toMarkdown } from "@/lib/markdown";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const guide = await getGuide((await params).slug);
  const headers = { "Content-Type": "text/markdown; charset=utf-8" };
  if (!guide) return new Response("No guide for that app yet.\n", { status: 404, headers });
  return new Response(toMarkdown(guide, new URL(req.url).origin), { headers });
}
