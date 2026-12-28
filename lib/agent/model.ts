import { GoogleGenAI, type Interactions } from "@google/genai";
import { z } from "zod";

/**
 * The only file that knows which AI provider is in use. The agents need two things from it:
 * a conversation that can call tools, and an answer in a fixed JSON shape.
 */

export const MODEL = process.env.SCOPEOUT_MODEL || "gemini-4-neon";
export const hasModelKey = () => !!process.env.GEMINI_API_KEY;

let client: GoogleGenAI | undefined;
function ai(): GoogleGenAI {
  client ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return client;
}

export type Usage = { calls: number; input: number; cached: number; output: number };
export const newUsage = (): Usage => ({ calls: 0, input: 0, cached: 0, output: 0 });
function count(total: Usage, u: Interactions.Usage | undefined): void {
  total.calls += 1;
  total.input += u?.total_input_tokens ?? 0;
  total.cached += u?.total_cached_tokens ?? 0;
  total.output += (u?.total_output_tokens ?? 0) + (u?.total_thought_tokens ?? 0);
}

export class ModelError extends Error {
  constructor(
    readonly kind: "key" | "busy" | "late" | "other",
    message: string,
  ) {
    super(message);
  }
}

/** A streamed answer can outlive its request timeout, so the clock is enforced here too. */
async function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ModelError("late", "Out of time")), ms);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Retries short outages, and turns provider errors into kinds the site can explain. `until` is when the
 * caller needs an answer: no attempt may run past it, because the host stops the whole run soon after.
 */
async function call<T>(until: number, run: (options: { timeout: number; maxRetries: 0 }) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const left = until - Date.now();
    if (left < 5000) throw new ModelError("late", "Out of time");
    try {
      return await within(run({ timeout: Math.min(left, 120_000), maxRetries: 0 }), left);
    } catch (err) {
      if (err instanceof ModelError) throw err;
      const status = (err as { status?: unknown }).status;
      const code = typeof status === "number" ? status : 0;
      const message = err instanceof Error ? err.message : String(err);
      const retry = code === 429 || code >= 500 || code === 0;
      if (retry && attempt < 2 && until - Date.now() > 15_000) {
        await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
        continue;
      }
      if (code === 401 || code === 403 || /API key/i.test(message)) throw new ModelError("key", message);
      throw new ModelError(code === 429 ? "busy" : "other", message);
    }
  }
}

const SETTINGS = {
  model: MODEL,
  // Nothing is kept on the provider's side, so each turn sends the whole conversation.
  store: false,
  generation_config: { thinking_level: "low" as const, max_output_tokens: 32_000 },
};

function schemaOf(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  return rest;
}

export type Tool = { name: string; description: string; input: z.ZodType };
export type ToolCall = { id: string; name: string; args: unknown };

export class Conversation {
  private steps: Interactions.Step[] = [];
  private tools: Interactions.Tool[];

  constructor(
    private system: string,
    tools: Tool[],
    private usage: Usage,
  ) {
    this.tools = tools.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: schemaOf(t.input) }));
  }

  say(text: string): void {
    this.steps.push({ type: "user_input", content: [{ type: "text", text }] });
  }

  answer(call: ToolCall, text: string): void {
    this.steps.push({ type: "function_result", name: call.name, call_id: call.id, result: [{ type: "text", text }] });
  }

  async next(until: number): Promise<{ calls: ToolCall[]; text: string }> {
    const reply = await call(until, (options) =>
      ai().interactions.create({ ...SETTINGS, system_instruction: this.system, tools: this.tools, input: this.steps }, options),
    );
    count(this.usage, reply.usage);
    const steps = reply.steps ?? [];
    const calls = steps.flatMap((s) => (s.type === "function_call" ? [{ id: s.id, name: s.name, args: s.arguments }] : []));
    if (!calls.length && reply.status !== "completed") throw new ModelError("other", `The model stopped early (${reply.status})`);
    this.steps.push(...steps);
    return { calls, text: reply.output_text ?? "" };
  }
}

export async function generate<T>(opts: {
  system: string;
  input: string;
  schema: z.ZodType<T>;
  usage: Usage;
  until: number;
  thinking?: "low" | "medium";
  onText?: (soFar: string) => void;
}): Promise<T> {
  let problem = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const text = await call(opts.until, async (options) => {
      const stream = await ai().interactions.create(
        {
          ...SETTINGS,
          generation_config: { ...SETTINGS.generation_config, thinking_level: opts.thinking ?? "low" },
          system_instruction: opts.system,
          input: opts.input,
          response_format: { type: "text", mime_type: "application/json", schema: schemaOf(opts.schema) },
          stream: true,
        },
        options,
      );
      let out = "";
      for await (const event of stream) {
        if (event.event_type === "step.delta" && event.delta?.type === "text") {
          out += event.delta.text;
          opts.onText?.(out);
        } else if (event.event_type === "interaction.completed") {
          count(opts.usage, event.interaction.usage);
        } else if (event.event_type === "error") {
          throw new ModelError("other", event.error?.message ?? "The model stopped early");
        }
      }
      return out;
    });
    try {
      const parsed = opts.schema.safeParse(JSON.parse(text));
      if (parsed.success) return parsed.data;
      problem = parsed.error.issues[0]?.message ?? "wrong shape";
    } catch {
      problem = "not valid JSON";
    }
  }
  throw new ModelError("other", `The answer came back incomplete (${problem})`);
}

/** Google Search through a small fast model. It only finds addresses; nothing it says is used as evidence. */
const SEARCH_MODEL = process.env.SCOPEOUT_SEARCH_MODEL || "gemini-3.5-flash-lite";

export async function findPages(query: string): Promise<{ title: string; url: string; snippet: string }[]> {
  const reply = await call(Date.now() + 30_000, (options) =>
    ai().interactions.create(
      {
        model: SEARCH_MODEL,
        store: false,
        generation_config: { thinking_level: "minimal", max_output_tokens: 2000 },
        tools: [{ type: "google_search" }],
        input: `Search Google for: ${query}\nThen list the 8 most useful pages you found, the provider's own developer documentation first. One line per page saying what it covers.`,
      },
      options,
    ),
  );
  const hits: { title: string; url: string; snippet: string }[] = [];
  for (const step of reply.steps ?? []) {
    if (step.type !== "model_output") continue;
    for (const part of step.content ?? []) {
      if (part.type !== "text") continue;
      const bytes = Buffer.from(part.text);
      for (const a of part.annotations ?? []) {
        if (a.type !== "url_citation" || !a.url) continue;
        // Offsets count bytes, not characters.
        const snippet = bytes.subarray(a.start_index ?? 0, a.end_index ?? 0).toString("utf8").replace(/\(?https?:\/\/\S+/g, "").trim();
        hits.push({ title: a.title ?? "", url: a.url, snippet: snippet.slice(0, 260) });
      }
    }
  }
  return hits;
}
