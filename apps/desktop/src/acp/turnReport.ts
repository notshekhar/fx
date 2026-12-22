/**
 * What a finished turn's prompt response says it used, in one shape for every
 * agent: its tokens, and where the agent gives them only here, its cost and
 * the context it left behind.
 *
 * Measured 2026-12-22:
 * - Claude, Codex, opencode and Antigravity answer with ACP's `usage`, added
 *   up over every model call of the turn. Context and cost come separately,
 *   as `usage_update`.
 * - Grok Build 1.0.117 sends no `usage_update` and no `usage`. Its `_meta` has
 *   both: `totalTokens` is the context after the last call, `usage` the sum
 *   over the turn (three calls: 27,237 against 80,804).
 */
import type { PromptResponse } from "@agentclientprotocol/sdk";

export interface TurnTokens {
  /** Sent to the model and not read from or written to its cache. */
  readonly input: number;
  /** Everything the model wrote, reasoning included. */
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
  /** The part of `output` that was reasoning; 0 when the agent doesn't say. */
  readonly reasoning: number;
}

export interface TurnReport {
  readonly tokens?: TurnTokens;
  /** The turn's own cost, from an agent that prices each turn. */
  readonly costUsd?: number;
  /** The context the turn left, from an agent that reports it only here. */
  readonly context?: { readonly used: number; readonly model?: string };
}

type Rec = Record<string, unknown>;

/** xAI prices in ticks: ten billion to the dollar. */
const GROK_TICKS_PER_USD = 10_000_000_000;

const rec = (value: unknown): Rec => (value && typeof value === "object" ? (value as Rec) : {});
const count = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);

export function turnReport(response: PromptResponse | undefined): TurnReport {
  const usage = (response as { usage?: Rec | null } | undefined)?.usage;
  const meta = rec(response?._meta);
  if (usage) return { tokens: standardTokens(usage, meta) };
  return grokReport(meta);
}

function standardTokens(usage: Rec, meta: Rec): TurnTokens {
  const input = count(usage["inputTokens"]);
  const written = count(usage["outputTokens"]);
  const cacheRead = count(usage["cachedReadTokens"]);
  const cacheWrite = count(usage["cachedWriteTokens"]);
  const thought = count(usage["thoughtTokens"]);
  // ACP doesn't say whether output holds the reasoning. Codex and Antigravity
  // count it in, opencode beside it; the total tells which.
  const besideOutput = thought > 0 && count(usage["totalTokens"]) === input + written + cacheRead + cacheWrite + thought;
  const quota = rec(rec(meta["quota"])["token_count"]);
  return {
    input,
    output: besideOutput ? written + thought : written,
    cacheRead,
    cacheWrite,
    reasoning: thought || count(quota["reasoningOutputTokens"]),
  };
}

/** Grok's `inputTokens` holds the cached ones, unlike ACP's. */
function grokReport(meta: Rec): TurnReport {
  const usage = rec(meta["usage"]);
  if (typeof meta["totalTokens"] !== "number" || typeof usage["inputTokens"] !== "number") return {};
  const cacheRead = count(usage["cachedReadTokens"]);
  const cacheWrite = count(usage["cacheCreationTokens"]);
  return {
    tokens: {
      input: Math.max(0, count(usage["inputTokens"]) - cacheRead - cacheWrite),
      output: count(usage["outputTokens"]),
      cacheRead,
      cacheWrite,
      reasoning: count(usage["reasoningTokens"]),
    },
    ...(typeof usage["costUsdTicks"] === "number" ? { costUsd: usage["costUsdTicks"] / GROK_TICKS_PER_USD } : {}),
    context: {
      used: meta["totalTokens"],
      ...(typeof meta["modelId"] === "string" ? { model: meta["modelId"] } : {}),
    },
  };
}

/**
 * Each model's context window, from the model list Grok puts on an opened
 * session (`models.availableModels[]._meta.totalContextTokens`). Empty for the
 * agents that send the size with every reading.
 */
export function contextSizes(opened: unknown): ReadonlyMap<string, number> {
  const models = rec(rec(opened)["models"])["availableModels"];
  if (!Array.isArray(models)) return new Map();
  return new Map(
    models.map(rec).flatMap((model): [string, number][] => {
      const size = count(rec(model["_meta"])["totalContextTokens"]);
      return typeof model["modelId"] === "string" && size > 0 ? [[model["modelId"], size]] : [];
    }),
  );
}
