/**
 * oren's goal tool: how an agent ends a `/goal` loop (core/goals.ts) — the way
 * Codex's own goals end, with the agent saying the goal is met.
 */
import { requireString } from "../../core/handlers/table.js";
import type { GoalRow } from "../../store/index.js";
import { textResult, type OrenTool } from "../protocol.js";

export type GoalReport = (sessionId: string, status: "complete" | "blocked", note: string) => GoalRow;

export function goalTools(report: GoalReport): OrenTool[] {
  return [
    {
      name: "goal_update",
      description:
        "End this thread's /goal loop. Call with status \"complete\" only once the goal is fully met and you have checked it " +
        "(run the tests, read the output); call with status \"blocked\" when you cannot go on without the person. " +
        "Until then oren asks you to continue after every turn.",
      inputSchema: {
        type: "object",
        properties: {
          status: { type: "string", enum: ["complete", "blocked"] },
          note: { type: "string", description: "One line: the evidence the goal is met, or what you need from the person." },
        },
        required: ["status", "note"],
      },
      run: (args, { sessionId }) => {
        const status = requireString(args, "status");
        if (status !== "complete" && status !== "blocked") throw new Error('status must be "complete" or "blocked"');
        const goal = report(sessionId, status, requireString(args, "note"));
        return textResult(`Goal ${goal.status}: ${goal.objective}`);
      },
    },
  ];
}
