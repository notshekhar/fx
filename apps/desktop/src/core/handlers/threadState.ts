/**
 * What keeps a thread going without the person, as the composer shows it:
 * its goal, the usage limit its last turn stopped at, and snoozing.
 * oren's own methods; a change is announced as `session.status` `state`.
 */
import type { GoalAction } from "../goals.js";
import { snoozeThread } from "../snooze.js";
import { requireString, type CoreDeps, type HandlerTable } from "./table.js";

const GOAL_ACTIONS: ReadonlySet<string> = new Set<GoalAction>(["pause", "resume", "clear"]);

export function threadStateHandlers(deps: CoreDeps): HandlerTable {
  const { goals, recovery } = deps;
  return {
    "thread.state": (params) => {
      const sessionId = requireString(params, "sessionId");
      return { goal: goals.get(sessionId), limit: recovery.limitState(sessionId) };
    },
    "goal.control": (params) => {
      const action = requireString(params, "action");
      if (!GOAL_ACTIONS.has(action)) throw new Error(`Unknown goal action: ${action}`);
      return { goal: goals.control(requireString(params, "sessionId"), action as GoalAction) };
    },
    "limit.resume": (params) => {
      recovery.resumeNow(requireString(params, "sessionId"));
      return { ok: true };
    },
    "limit.autoResume": (params) => {
      recovery.setAutoResume(requireString(params, "sessionId"), params["autoResume"] !== false);
      return { ok: true };
    },
    "limit.snooze": (params) => {
      recovery.snoozeUntilReset(requireString(params, "sessionId"), params["snooze"] !== false);
      return { ok: true };
    },
    /** The sidebar's Snooze: `until` in epoch ms, or null to wake. */
    "session.snooze": (params) => {
      const until = params["until"];
      if (until !== null && (typeof until !== "number" || !Number.isFinite(until))) throw new Error("until must be epoch ms, or null to wake");
      snoozeThread(deps.store, deps.live, requireString(params, "sessionId"), until);
      return { ok: true };
    },
  };
}
