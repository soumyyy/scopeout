import { z } from "zod";
import { ROUTE_IDS, STAGES } from "../schema";

/** What the writer agent returns. Every `evidence` entry must be an id the researcher recorded. */

const stageId = z.enum(STAGES);
const evidence = z.array(z.string()).describe("Evidence ids such as E3 or T1. Empty if nothing recorded supports this.");
const routes = z.array(z.enum(ROUTE_IDS)).describe("Ids of the routes this applies to. Empty if it applies to every route.");

const StageSchema = z.object({
  id: stageId,
  applies: z.boolean().describe("False when this route has no such step"),
  who: z.string().describe("Who can connect once this stage is done. Under 12 words."),
  gate: z.string().describe("What must happen to reach this stage, and the condition that triggers it. One sentence."),
  earn_first: z.string().describe("Something the developer must earn before they may apply, such as '10 active workspaces'. Under 10 words, no brackets. Empty if none."),
  wait_days_min: z.number().describe("Calendar days waiting on the provider for this stage alone. 0 if none or if the source only says 'up to'. Same as the maximum if the source gives one typical time. -1 if there is a wait of unknown length."),
  wait_days_max: z.number().describe("-1 if unknown"),
  wait_basis: z.enum(["none", "provider_states", "third_party", "estimate", "unknown"]),
  evidence,
});

const RouteSchema = z.object({
  id: z.enum(ROUTE_IDS),
  name: z.string().describe("What the agent can do on this route, starting with a verb. Under 7 words, such as 'Read and manage mail' or 'Only send mail'."),
  about: z.string().describe("Which permissions it needs and why its approval differs from the other routes. One or two sentences."),
  difficulty: z.enum(["easy", "moderate", "hard", "gated"]),
  difficulty_reason: z.string(),
  stages: z.array(StageSchema).describe("Exactly four, in order: build, testers, customers, listed"),
});

export const DraftSchema = z.object({
  headline: z.string().describe("The answer for the first route in one sentence, under 90 characters"),
  summary: z.string().describe("Two or three sentences: what is easy, what holds you up, what to start first"),
  routes: z.array(RouteSchema).describe("1 to 3 routes. The first is the one most AI agents need."),
  shortcuts: z
    .array(
      z.object({
        title: z.string().describe("The choice to make, starting with a verb"),
        detail: z.string().describe("What it saves and what the developer gives up"),
        evidence,
      }),
    )
    .describe("0 to 3 legitimate choices, other than changing route, that make the road to customers shorter. Empty if the findings support none."),
  requirements: z.array(
    z.object({ title: z.string(), detail: z.string(), kind: z.enum(["account", "legal", "content", "technical", "money"]), stage: stageId, routes, evidence }),
  ),
  steps: z.array(
    z.object({
      title: z.string().describe("Starts with a verb"),
      detail: z.string(),
      stage: stageId,
      routes,
      owner: z.enum(["agent", "you"]).describe("agent: a coding agent can finish it alone. you: needs a login, payment, legal agreement or a decision."),
      minutes_min: z.number().describe("Hands-on minutes, not counting any waiting"),
      minutes_max: z.number(),
      link: z.string().describe("Exact page to open, or empty"),
      paste: z.string().describe("Values to copy: scopes, redirect URI pattern, config. One per line. Empty if none."),
      if_stuck: z.string().describe("The likely blocker and what to do about it. Empty if none."),
      evidence,
    }),
  ),
  catches: z.array(z.object({ title: z.string(), detail: z.string(), impact: z.enum(["blocks_launch", "costs_time", "good_to_know"]), routes, evidence })),
  scopes: z.array(
    z.object({ scope: z.string(), allows: z.string(), gate: z.enum(["none", "review", "strict_review", "partner_only", "unknown"]), evidence }),
  ),
  oauth: z.object({
    authorize_url: z.string(),
    token_url: z.string(),
    console_url: z.string(),
    pkce: z.string(),
    token_lifetime: z.string(),
    redirect_rules: z.string(),
    evidence,
  }),
  support: z.object({
    where: z.string().describe("Where to ask for help with approval"),
    url: z.string(),
    email_subject: z.string(),
    email_body: z.string().describe("Ready to send, with [brackets] for details only the developer knows"),
    evidence,
  }),
  unknowns: z.array(z.object({ question: z.string(), why_it_matters: z.string(), how_to_find_out: z.string() })),
});
