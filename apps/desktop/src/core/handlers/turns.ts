/** Talking to the agent: sending, stopping, compacting, and answering its permission questions. */
import { modeFromOption } from "../agentOptions.js";
import type { Decision } from "../approvals.js";
import { optionalString, requireString, type CoreDeps, type HandlerTable } from "./table.js";

const DECISIONS = new Set<Decision>(["once", "always", "never", "deny"]);

function imagesOf(value: unknown): { data: string; mediaType: string }[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (image): image is { data: string; mediaType: string } =>
      typeof image?.data === "string" && typeof image?.mediaType === "string",
  );
}

export function turnHandlers(deps: CoreDeps): HandlerTable {
  return {
    "session.send": (params) => {
      const model = optionalString(params, "model");
      const thinking = optionalString(params, "thinking");
      const mode = modeFromOption(optionalString(params, "agent"));
      deps.turns.start({
        sessionId: requireString(params, "sessionId"),
        input: typeof params["input"] === "string" ? params["input"] : "",
        images: imagesOf(params["images"]),
        ...(model ? { model } : {}),
        ...(thinking ? { thinking } : {}),
        ...(mode ? { mode } : {}),
      });
      return { ok: true };
    },
    "session.cancel": async (params) => {
      await deps.turns.cancel(requireString(params, "sessionId"));
      return { ok: true };
    },
    "session.compact": (params) => deps.turns.compact(requireString(params, "sessionId")),
    "session.approve": (params) => {
      const decision = requireString(params, "decision") as Decision;
      if (!DECISIONS.has(decision)) throw new Error(`Unknown decision: ${decision}`);
      deps.approvals.decide(requireString(params, "approvalId"), decision);
      return { ok: true };
    },
  };
}
