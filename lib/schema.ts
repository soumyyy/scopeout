import type { z } from "zod";
import type { DraftSchema } from "./agent/draft";

/** The guide format. Free of the validation library, because the browser loads this file too. */

export const STAGES = ["build", "testers", "customers", "listed"] as const;
export type StageId = (typeof STAGES)[number];
/** A route is a set of permissions with its own approval, such as sending mail against reading it. */
export const ROUTE_IDS = ["a", "b", "c"] as const;
export type RouteId = (typeof ROUTE_IDS)[number];

export type Draft = z.infer<typeof DraftSchema>;
export type Route = Draft["routes"][number];
export type Stage = Route["stages"][number];

export type PageEvidence = {
  id: string;
  kind: "page";
  topic: string;
  claim: string;
  quotes: string[];
  url: string;
  title: string;
  official: boolean;
  readAt: string;
};
export type TestEvidence = {
  id: string;
  kind: "test";
  name: string;
  outcome: "pass" | "fail" | "info";
  result: string;
  url: string;
  at: string;
};
export type Evidence = PageEvidence | TestEvidence;

export type Correction = { where: string; before: string; after: string; reason: string };

export type App = { slug: string; name: string; website: string; domains: string[]; about: string };

export type Guide = {
  app: App;
  draft: Draft;
  evidence: Evidence[];
  corrections: Correction[];
  /** False when the second agent could not finish, so nothing in the guide has been cross-checked. */
  reviewed: boolean;
  composio: { managed: boolean; id: string } | null;
  generatedAt: string;
  model: string;
  seconds: number;
  pagesRead: number;
};

/** How far a reader can trust a statement. Decided by code from the evidence, never by the model. */
export type Trust = "tested" | "official" | "third_party" | "unconfirmed";

export function trustOf(ids: string[], evidence: Evidence[]): Trust {
  const found = evidence.filter((e) => ids.includes(e.id));
  // A page outranks a test: a live endpoint proves the address works, not everything said around it.
  if (found.some((e) => e.kind === "page" && e.official)) return "official";
  if (found.some((e) => e.kind === "page")) return "third_party";
  if (found.some((e) => e.kind === "test" && e.outcome === "pass")) return "tested";
  return "unconfirmed";
}

export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
}
