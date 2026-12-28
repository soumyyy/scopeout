import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { GuideView } from "@/components/guide-view";
import { auditFor } from "@/lib/audit";
import { getGuide } from "@/lib/guides";
import { ROUTE_IDS, STAGES, type RouteId, type StageId } from "@/lib/schema";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const load = cache(getGuide);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const guide = await load(slug);
  if (!guide) return { title: "No guide yet" };
  return {
    title: `Getting your ${guide.app.name} OAuth app approved`,
    description: guide.draft.headline,
    alternates: { types: { "text/markdown": `/guides/${slug}.md` } },
  };
}

export default async function GuidePage({ params, searchParams }: Props) {
  const guide = await load((await params).slug);
  if (!guide) notFound();
  const { for: asked, need } = await searchParams;
  return (
    <GuideView
      key={guide.generatedAt}
      guide={guide}
      asked={STAGES.includes(asked as StageId) ? (asked as StageId) : "customers"}
      audited={guide.corrections.some((c) => c.reason.startsWith("Found by a separate check")) ? auditFor(guide.app.slug).length : 0}
      need={ROUTE_IDS.includes(need as RouteId) ? (need as RouteId) : "a"}
    />
  );
}
