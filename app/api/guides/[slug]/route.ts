import { getGuide } from "@/lib/guides";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const guide = await getGuide((await params).slug);
  if (!guide) return Response.json({ error: "No guide for that app yet." }, { status: 404 });
  return Response.json(guide);
}
