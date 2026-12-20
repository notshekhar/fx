/**
 * Turn diffs and "Edit from here": the renderer's
 * `orchestration.getTurnDiff` / `getFullThreadDiff` and
 * `thread.checkpoint.revert`, answered from the thread's checkpoints.
 */
import { diffCheckpoints } from "../../workspace/checkpoints.js";
import { rewindThread } from "../rewind.js";
import { requireString, type CoreDeps, type HandlerTable, type Params } from "./table.js";

function requireTurnCount(params: Params, key: string): number {
  const value = params[key];
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) throw new Error(`${key} must be a whole number`);
  return value;
}

export function checkpointHandlers(deps: CoreDeps): HandlerTable {
  const { store } = deps;
  return {
    /** The patch between two turns' checkpoints; 0 is the folder before the first turn. */
    "checkpoint.diff": async (params) => {
      const sessionId = requireString(params, "sessionId");
      const from = requireTurnCount(params, "fromTurnCount");
      const to = requireTurnCount(params, "toTurnCount");
      const fromCheckpoint = store.checkpoints.get(sessionId, from);
      const toCheckpoint = store.checkpoints.get(sessionId, to);
      if (!fromCheckpoint || !toCheckpoint) throw new Error(`This thread has no checkpoint for turns ${from} to ${to}`);
      const diff = await diffCheckpoints(toCheckpoint.cwd, fromCheckpoint.ref, toCheckpoint.ref, {
        ignoreWhitespace: params["ignoreWhitespace"] === true,
      });
      return { diff };
    },
    "session.rewind": (params) =>
      rewindThread(deps, {
        sessionId: requireString(params, "sessionId"),
        turnCount: requireTurnCount(params, "turnCount"),
        restoreFiles: params["restoreFiles"] === true,
      }),
  };
}
