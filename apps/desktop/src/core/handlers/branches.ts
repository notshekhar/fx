/**
 * Branching a thread from any message: loop's `session.fork` and
 * `session.branches`, which drive the fork controls already in the
 * transcript.
 */
import { branchesOf, forkThread, type ForkPosition } from "../branches.js";
import { requireString, type CoreDeps, type HandlerTable } from "./table.js";

function positionOf(value: unknown): ForkPosition {
  if (value === "at" || value === "before") return value;
  throw new Error('position must be "at" or "before"');
}

export function branchHandlers(deps: CoreDeps): HandlerTable {
  const { store, live } = deps;
  return {
    "session.fork": (params) => {
      const result = forkThread(store, requireString(params, "sessionId"), requireString(params, "entryId"), positionOf(params["position"]));
      live.status(result.sessionId, "created");
      return result;
    },
    "session.branches": (params) => branchesOf(store, requireString(params, "sessionId")),
  };
}
