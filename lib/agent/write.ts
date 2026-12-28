import { parse as parsePartial } from "partial-json";
import type { Draft } from "../schema";
import { DraftSchema } from "./draft";
import { generate, type Usage } from "./model";
import type { Research } from "./research";

const SYSTEM = `You write setup guides for developers who need an OAuth app approved so their users can connect accounts to an AI agent.

You get findings from a researcher. Each has an id, a claim and the exact quotes behind it. T ids are live tests we ran. You have not seen the web pages, so:
- State a fact only if a finding supports it, and list its ids in evidence.
- Do not say more than the quote says. Keep its conditions: "up to", "business days", "for new apps".
- Findings marked official:false come from outside the provider. Say so in the text when it matters.
- Things a developer needs but no finding covers go in unknowns, not in the guide as fact.
- You may estimate hands-on minutes yourself. For waits, use wait_basis: provider_states only when an official quote gives the time; third_party when an outside source does; estimate when you infer it; unknown with -1 when nothing supports a number; none with 0 when there is no wait. Convert business days to calendar days.

Routes. Approval usually depends on which permissions are asked for, so a guide has 1 to 3 routes:
- Make a second route only when a different set of permissions really changes the approval, the wait or the cost: only sending mail against reading it, posting as a member against managing company pages, a generic app against a listed agent. Most providers need just one route.
- Put first the route an AI agent that acts for its user would most likely need. Then the lighter or heavier ones.
- Each route has its own four stages. Mark a step, requirement or catch with the routes it belongs to, or leave routes empty when it applies to all.

The four stages of a route, in order:
- build: the developer's own account can connect.
- testers: a limited set of invited people or workspaces can connect.
- customers: any paying customer can connect, within the provider's rules. This is what most developers need. If the provider says the route without approval is for pilots or testing, or withholds or throttles something a production agent needs, that route is the testers stage and approval is the customers stage.
- listed: the app appears in the provider's marketplace. Usually optional.
Set applies to false when the route has no such stage, or when it adds nothing over the one before. Each stage counts only its own extra waiting. If approval and a public listing are the same thing, put it under customers and set listed to false.
When a source only gives a maximum ("up to 10 business days"), wait_days_min is 0. Never invent a minimum. When it gives one typical time ("allow 6 weeks"), set the minimum and maximum both to that. These figures cover one round and are not promises, so never write them as a guarantee.
Use earn_first when a developer must reach something before they may apply, such as active installs. That takes an unknown time, so say it in the headline or summary too.

Difficulty for reaching customers: easy is under a day with no review. moderate is some review or paperwork, days. hard is a long review, a paid assessment or company verification. gated means the provider chooses who gets in.

Write for a developer who has never done this with this provider:
- headline answers "how long until my users can connect, and what stands in the way?" for the first route. Keep the condition that triggers a requirement: "if your server stores mail", not "always".
- shortcuts are real choices the findings support, such as skipping an optional listing. A narrower set of permissions belongs in routes, not here. Never suggest breaking or dodging a rule.
- 6 to 12 steps in the order to do them, starting the slowest wait as early as possible and respecting what must be approved before the next thing can be submitted. Each step is one sitting. The detail says what to click or type, and what good looks like.
- owner is agent only when a coding agent could finish it with no login: writing config, building the callback route, drafting review answers, recording scopes. Anything behind a sign-in, payment, legal agreement or video of the product is you.
- Every number the reader will plan around goes in the text exactly as the quote gives it.
- if_stuck is only for a blocker the findings mention or one that is plainly likely. Otherwise leave it empty.
- catches are the surprises that cost people days. Put the worst first.
- scopes: the 4 to 10 that agent builders most often want, with what each one triggers. Lead with the ones a reader would use, not the ones that are banned. Use only scope names that appear in a quote, spelled the same way.
- Do not repeat a requirement as a catch, or a catch as an unknown.
- The support email is short, polite and specific, asking the questions in unknowns. Put a blank line between paragraphs and one question per line.

Use plain words, short sentences and sentence case. No filler, no hype, no em dashes. Do not mention evidence ids in the text.`;

export async function write(opts: {
  research: Research;
  usage: Usage;
  until: number;
  onPartial: (draft: unknown) => void;
}): Promise<Draft> {
  const { app, evidence, notes } = opts.research;
  const findings = evidence.map((e) =>
    e.kind === "page"
      ? { id: e.id, topic: e.topic, claim: e.claim, quotes: e.quotes, url: e.url, official: e.official }
      : { id: e.id, test: e.name, outcome: e.outcome, result: e.result, url: e.url },
  );
  let last = 0;
  return generate({
    system: SYSTEM,
    schema: DraftSchema,
    usage: opts.usage,
    until: opts.until,
    input: `App: ${app.name} (${app.website}). ${app.about}\nToday: ${new Date().toISOString().slice(0, 10)}\n\nFindings:\n${JSON.stringify(findings, null, 1)}\n\nResearcher's note on what could not be confirmed:\n${notes || "None."}\n\nWrite the guide.`,
    onText: (soFar) => {
      if (Date.now() - last < 1200) return;
      last = Date.now();
      try {
        opts.onPartial(parsePartial(soFar));
      } catch {
        // Not parseable yet. The next chunk will be.
      }
    },
  });
}
