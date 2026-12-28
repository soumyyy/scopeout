import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { RunView } from "@/components/run-view";
import { listGuides } from "@/lib/guides";
import { getRun } from "@/lib/runs";

export const metadata: Metadata = { title: "Researching", robots: { index: false } };

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const run = await getRun((await params).id);
  if (!run) notFound();
  if (run.joined) redirect(`/runs/${run.joined}`);
  if (run.status === "done" && run.slug) redirect(`/guides/${run.slug}`);
  const ready = (await listGuides()).map((g) => ({ slug: g.app.slug, name: g.app.name }));
  return <RunView first={run} ready={ready} />;
}
