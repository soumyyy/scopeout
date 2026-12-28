// Stands in for the Gemini API so tests are free and repeatable. The site itself has no test mode:
// it is only told to use this address. Pages are still read from the real web (one very stable one).
import { createServer } from "node:http";

const PAGE = "https://www.rfc-editor.org/rfc/rfc6749.txt";
const say = (text) => ({ type: "model_output", content: [{ type: "text", text }] });
const use = (name, args) => ({ type: "function_call", id: `${name}-${Math.random()}`, name, arguments: args });

function research(body) {
  const input = JSON.stringify(body.input);
  const typed = /The developer typed: \\+"(.*?)\\+"/.exec(input)?.[1] ?? "";
  if (/mercury$/i.test(typed)) return [use("stop", { reason: "ambiguous", message: "Several products are called Mercury.", options: ["Mercury Bank", "Mercury Email"] })];
  if (/zzyzx/i.test(typed)) return [use("stop", { reason: "not_found", message: "No product with this name turned up.", options: [] })];
  const done = (name) => input.includes(`"name":"${name}"`);
  if (!done("identify_app")) {
    return [
      use("identify_app", { name: "Acme Docs", website: "https://www.rfc-editor.org", official_domains: ["rfc-editor.org"], about: "A shared document editor" }),
      use("read_pages", { urls: [PAGE] }),
    ];
  }
  if (!done("record_findings")) {
    const f = (topic, claim, ...quotes) => ({ topic, claim, quotes, url: PAGE });
    return [
      use("record_findings", {
        findings: [
          f("limits_before_approval", "Clients must be registered first", "Before initiating the protocol, the client registers with the"),
          f("review_trigger", "Registration is outside the protocol", "client registers with the authorization server are beyond the scope"),
          f("review_time", "Codes last at most 10 minutes", "A maximum authorization code lifetime of 10 minutes is"),
          f("commercial_use", "This line is invented", "Every client may be sold to anyone at any time"),
          f("commercial_use", "Codes live for 45 minutes", "A maximum authorization code lifetime of 10 minutes is"),
          f("scopes_open", "Use docs:read and docs:write", "The value of the scope parameter is expressed as a list of"),
        ],
      }),
      use("check_oauth", { authorize_url: "", token_url: "", console_url: "", issuer_url: "" }),
    ];
  }
  return [say("Could not confirm how long approval takes.")];
}

const stage = (id, extra = {}) => ({ id, applies: true, who: "Anyone", gate: `Gate for ${id}.`, earn_first: "", wait_days_min: 0, wait_days_max: 0, wait_basis: "none", evidence: ["E1"], ...extra });
const step = (title, stage, owner = "you", extra = {}) => ({ title, detail: `${title} in detail.`, stage, routes: [], owner, minutes_min: 10, minutes_max: 20, link: "", paste: "", if_stuck: "", evidence: ["E1"], ...extra });
const route = (id, name, customers) => ({
  id, name, about: `About: ${name}.`, difficulty: "moderate", difficulty_reason: "There is a review.",
  stages: [stage("build"), stage("testers", { applies: false }), stage("customers", customers), stage("listed", { wait_days_min: -1, wait_days_max: -1, wait_basis: "unknown" })],
});
const DRAFT = {
  headline: "Customers can connect after a review of up to two weeks.",
  summary: "Building is quick. Approval is the slow part.",
  routes: [route("a", "Read and write docs", { wait_days_max: 14, wait_basis: "provider_states", evidence: ["E3"] }), route("b", "Only read docs", {})],
  shortcuts: [],
  requirements: [{ title: "A registered client", detail: "Register before you start.", kind: "account", stage: "build", routes: [], evidence: ["E1"] }],
  steps: [step("Create the app", "build"), step("Build the callback", "build", "agent", { paste: "https://example.com/callback" }), step("Ask for review", "customers", "you", { routes: ["a"] }), step("Submit the listing", "listed")],
  catches: [{ title: "Codes are short lived", detail: "Codes never expire.", impact: "costs_time", routes: [], evidence: ["E3"] }],
  scopes: [{ scope: "docs:read", allows: "Reading documents", gate: "none", evidence: ["E4"] }],
  oauth: { authorize_url: "https://www.rfc-editor.org/authorize", token_url: "https://www.rfc-editor.org/token", console_url: "https://www.rfc-editor.org/apps", pkce: "Supported", token_lifetime: "Not stated", redirect_rules: "Must match", evidence: ["E1"] },
  support: { where: "Write to support.", url: "", email_subject: "Review time", email_body: "Hello,\n\nHow long is review?", evidence: [] },
  unknowns: [{ question: "How long is approval?", why_it_matters: "You cannot set a date.", how_to_find_out: "Ask support." }],
};
const REVIEW = { issues: [{ ref: "catches.0", problem: "contradicted", reason: "The quote gives a 10 minute maximum.", evidence: ["E3"], fixes: [{ field: "detail", value: "Codes last 10 minutes at most." }] }] };

createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  if (req.method === "GET") return res.end("ok");
  const body = JSON.parse(raw);
  const system = body.system_instruction ?? "";
  if (/outage/i.test(raw) && !system) return void res.writeHead(400, { "content-type": "application/json" }).end('{"error":{"message":"stub outage"}}');
  if (/developer typed: \\*"Outage/i.test(raw)) return void res.writeHead(400, { "content-type": "application/json" }).end('{"error":{"message":"stub outage"}}');
  if (body.response_format) {
    const text = JSON.stringify(system.startsWith("You check") ? REVIEW : DRAFT);
    res.writeHead(200, { "content-type": "text/event-stream" });
    const send = (e) => res.write(`event: ${e.event_type}\ndata: ${JSON.stringify(e)}\n\n`);
    for (let i = 0; i < text.length; i += 700) {
      send({ event_type: "step.delta", index: 0, delta: { type: "text", text: text.slice(i, i + 700) } });
      await new Promise((r) => setTimeout(r, 350));
    }
    send({ event_type: "interaction.completed", interaction: { id: "x", status: "completed", usage: {} } });
    return void res.end("data: [DONE]\n\n");
  }
  const steps = body.tools?.some((t) => t.type === "google_search") ? [say("No links.")] : research(body);
  await new Promise((r) => setTimeout(r, 400));
  res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ id: "x", object: "interaction", status: steps.some((s) => s.type === "function_call") ? "requires_action" : "completed", steps, usage: {} }));
}).listen(3312);
