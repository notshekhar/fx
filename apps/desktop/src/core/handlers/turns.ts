/** Talking to the agent: sending, stopping, compacting, and answering its permission questions. */
import { modeFromOption } from "../agentOptions.js";
import type { Decision, PromptAnswer } from "../prompts.js";
import { wakeThread } from "../snooze.js";
import { optionalString, requireString, type CoreDeps, type HandlerTable } from "./table.js";

const DECISIONS = new Set<Decision>(["once", "always", "never", "deny"]);

function imagesOf(value: unknown): { data: string; mediaType: string; at?: number }[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (image): image is { data: string; mediaType: string; at?: unknown } =>
        typeof image?.data === "string" && typeof image?.mediaType === "string",
    )
    .map((image) => ({
      data: image.data,
      mediaType: image.mediaType,
      ...(typeof image.at === "number" && image.at >= 0 ? { at: image.at } : {}),
    }));
}

export function turnHandlers(deps: CoreDeps): HandlerTable {
  return {
    "session.send": (params) => {
      const model = optionalString(params, "model");
      const thinking = optionalString(params, "thinking");
      const mode = modeFromOption(optionalString(params, "agent"));
      const fast = typeof params["fast"] === "boolean" ? params["fast"] : undefined;
      const messageId = optionalString(params, "messageId");
      const sessionId = requireString(params, "sessionId");
      const queued = deps.turns.running(sessionId);
      const send = {
        sessionId,
        ...(messageId ? { messageId } : {}),
        input: typeof params["input"] === "string" ? params["input"] : "",
        images: imagesOf(params["images"]),
        ...(model ? { model } : {}),
        ...(thinking ? { thinking } : {}),
        ...(mode ? { mode } : {}),
        ...(fast === undefined ? {} : { fast }),
      };
      // A new message wakes a snoozed thread (t3code's Snooze).
      wakeThread(deps.store, deps.live, sessionId);
      const goal = deps.goals.command(send);
      if (goal === null) deps.turns.start(send);
      // `queued`: no turn opens with this message now — one was running, so the
      // agent takes it in later, or it was a `/goal` that oren answered itself.
      return { ok: true, queued: queued || goal === "handled" };
    },
    "session.cancel": async (params) => {
      const takenBack = await deps.turns.cancel(requireString(params, "sessionId"), {
        sendQueued: params["sendQueued"] === true,
        takeBack: params["takeBack"] === true,
      });
      return { ok: true, takenBack };
    },
    /** What the thread's agent is waiting on the person for; every thread's without one. */
    "session.prompts": (params) => {
      const sessionId = params["sessionId"];
      return deps.prompts.list(typeof sessionId === "string" ? sessionId : undefined);
    },
    /** The person's answer to a prompt: an option's id, or a form's action and content. */
    "session.respond": (params) => {
      const promptId = requireString(params, "promptId");
      const optionId = params["optionId"];
      const action = params["action"];
      const content = params["content"];
      let answer: PromptAnswer;
      if (typeof optionId === "string") answer = { optionId };
      else if (action === "accept" || action === "decline" || action === "cancel") {
        answer = {
          action,
          ...(content && typeof content === "object" && !Array.isArray(content) ? { content: content as Record<string, unknown> } : {}),
        };
      } else throw new Error("session.respond needs an optionId or an action");
      deps.prompts.respond(promptId, answer);
      return { ok: true };
    },
    "session.compact": (params) => deps.turns.compact(requireString(params, "sessionId")),
    "session.approve": (params) => {
      const decision = requireString(params, "decision") as Decision;
      if (!DECISIONS.has(decision)) throw new Error(`Unknown decision: ${decision}`);
      deps.prompts.decide(requireString(params, "approvalId"), decision);
      return { ok: true };
    },
  };
}
