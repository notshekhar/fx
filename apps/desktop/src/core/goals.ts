/**
 * `/goal <criteria>`: oren keeps the agent working across turns until the goal
 * is met, for any ACP agent.
 *
 * t3code leaves this to the agents that have it built in (Claude Code's
 * `/goal`, Codex's thread goals); ACP carries neither, so oren runs the loop
 * itself the way Codex does: after every turn that ends without the goal
 * marked met, oren sends a continuation prompt, and the agent ends the loop by
 * calling oren's `goal_update` tool (mcp/tools/goal.ts) once it has checked the
 * goal is met — or is blocked on the person. A stop pauses the goal; a usage
 * limit or an error leaves it active for when the thread goes on.
 */
import type { GoalRow, Store } from "../store/index.js";
import type { LiveSessions } from "./live.js";
import type { FollowUp, SendParams, TurnEnd } from "./turns.js";

export type GoalCommand =
  | { readonly type: "show" }
  | { readonly type: "clear" }
  | { readonly type: "pause" }
  | { readonly type: "resume" }
  | { readonly type: "set"; readonly objective: string };

/** What the person can do to a goal from its banner. */
export type GoalAction = "pause" | "resume" | "clear";

/**
 * How many turns oren runs toward one goal before it stops and leaves it to the
 * person: enough for a long refactor or a test suite to go green step by
 * step, few enough that a goal the agent can never meet doesn't spend a plan.
 */
export const MAX_GOAL_TURNS = 30;

/** Reads a `/goal` control message (t3code's parseGoalCommand). A message with images is an ordinary prompt. */
export function parseGoalCommand(text: string, hasImages = false): GoalCommand | null {
  if (hasImages) return null;
  const match = /^\/goal(?:\s+([\s\S]*))?$/u.exec(text.trim());
  if (match === null) return null;
  const argument = (match[1] ?? "").trim();
  switch (argument.toLowerCase()) {
    case "":
    case "edit":
      return { type: "show" };
    case "clear":
      return { type: "clear" };
    case "pause":
      return { type: "pause" };
    case "resume":
      return { type: "resume" };
    default:
      return { type: "set", objective: argument };
  }
}

/** What the goal's first turn tells the agent, in place of the `/goal` the person typed. */
export function goalKickoff(objective: string): string {
  return [
    `The person set a goal for this thread: ${objective}`,
    "",
    "Work toward it now. oren keeps you going: after every turn that ends without the goal marked met, it asks you to continue.",
    'When the goal is fully met and you have checked it (run the tests, read the output), call oren\'s `goal_update` tool with status "complete" and one line of evidence.',
    'If you cannot go on without the person, call `goal_update` with status "blocked" and say what you need. Never mark it complete early.',
  ].join("\n");
}

/** What each continuation turn tells the agent. */
export function goalContinuation(goal: GoalRow): string {
  return [
    `Continue working toward the goal: ${goal.objective}`,
    "",
    `It is not marked met yet (turn ${goal.turns + 1} of at most ${MAX_GOAL_TURNS}).`,
    'If it is now fully met and checked, call oren\'s `goal_update` tool with status "complete"; if you are blocked on the person, call it with status "blocked". Otherwise keep going.',
  ].join("\n");
}

export interface GoalDeps {
  readonly store: Store;
  readonly live: LiveSessions;
  readonly start: (params: SendParams) => void;
  readonly followUp: (sessionId: string, followUp: FollowUp) => boolean;
  readonly running: (sessionId: string) => boolean;
  readonly cancel: (sessionId: string) => Promise<unknown>;
}

export class GoalRunner {
  readonly #deps: GoalDeps;
  /** A new goal waiting for the turn it replaces to end, by thread. */
  readonly #replacing = new Map<string, () => void>();

  constructor(deps: GoalDeps) {
    this.#deps = deps;
  }

  get(sessionId: string): GoalRow | null {
    return this.#deps.store.goals.get(sessionId);
  }

  /**
   * Answers a `/goal` the person sent: "turn" when its message opens a turn
   * now, "handled" when it doesn't (a control command, or a goal waiting for
   * the running turn to stop), null when the message isn't one.
   */
  command(params: SendParams): "turn" | "handled" | null {
    const command = parseGoalCommand(params.input, (params.images?.length ?? 0) > 0);
    if (!command) return null;
    if (command.type === "set") return this.#set(params, command.objective);
    if (command.type === "show") this.#note(params.sessionId, this.#describe(params.sessionId));
    else this.control(params.sessionId, command.type);
    return "handled";
  }

  /** Pause, resume or clear, from `/goal <action>` or the goal's banner. */
  control(sessionId: string, action: GoalAction): GoalRow | null {
    const goal = this.get(sessionId);
    if (!goal) throw new Error("This thread has no goal");
    if (action === "clear") {
      this.#deps.store.goals.clear(sessionId);
      this.#changed(sessionId, "Goal cleared");
      // Clearing a goal that is driving the turn ends that turn (t3code's rule).
      if (goal.status === "active" && this.#deps.running(sessionId)) void this.#deps.cancel(sessionId);
      return null;
    }
    if (action === "pause") {
      const paused = this.#deps.store.goals.update(sessionId, { status: "paused" });
      this.#changed(sessionId, "Goal paused");
      if (goal.status === "active" && this.#deps.running(sessionId)) void this.#deps.cancel(sessionId);
      return paused;
    }
    const resumed = this.#deps.store.goals.update(sessionId, { status: "active", ...(goal.status === "limited" ? { turns: 0 } : {}) });
    this.#changed(sessionId);
    this.#continue(sessionId);
    return resumed;
  }

  /** The agent's word through `goal_update`: the goal is met, or it is blocked. */
  report(sessionId: string, status: "complete" | "blocked", note: string): GoalRow {
    const goal = this.get(sessionId);
    if (!goal || goal.status !== "active") throw new Error("This thread has no active goal");
    const updated = this.#deps.store.goals.update(sessionId, { status, note })!;
    this.#changed(sessionId, status === "complete" ? `Goal met: ${note}` : `Goal blocked: ${note}`);
    return updated;
  }

  /** After a turn: count it toward an active goal, and go on unless it is met, stopped or out of turns. */
  turnEnded(sessionId: string, end: TurnEnd): void {
    const replace = this.#replacing.get(sessionId);
    if (replace) {
      this.#replacing.delete(sessionId);
      replace();
      return;
    }
    const goal = this.get(sessionId);
    if (!goal || goal.status !== "active") return;
    if (end.outcome === "cancelled") {
      this.#deps.store.goals.update(sessionId, { status: "paused" });
      this.#changed(sessionId, "Goal paused");
      return;
    }
    // A failed turn (a usage limit, an agent error) would only fail again:
    // the goal waits, active, for the thread to go on.
    if (end.outcome !== "done") return;
    const turns = goal.turns + 1;
    if (turns >= MAX_GOAL_TURNS) {
      this.#deps.store.goals.update(sessionId, { status: "limited", turns });
      this.#changed(sessionId, `Goal not met after ${turns} turns; stopped. Resume it to keep going.`);
      return;
    }
    this.#deps.store.goals.update(sessionId, { turns });
    // After the turn's own wrap-up: a message the person queued behind it goes first.
    queueMicrotask(() => this.#continue(sessionId));
  }

  /**
   * A new goal replaces whatever the agent was doing (t3code: it interrupts
   * the running turn), so it is set once that turn has ended — the stop must
   * not pause the goal it made way for.
   */
  #set(params: SendParams, objective: string): "turn" | "handled" {
    const begin = () => {
      this.#deps.store.goals.set(params.sessionId, objective);
      this.#changed(params.sessionId);
      this.#deps.start({ ...params, agentText: goalKickoff(objective) });
    };
    if (!this.#deps.running(params.sessionId)) {
      begin();
      return "turn";
    }
    this.#replacing.set(params.sessionId, begin);
    void this.#deps.cancel(params.sessionId);
    return "handled";
  }

  /** Sends the next continuation, if the goal is still active and the thread is free. */
  #continue(sessionId: string): void {
    const goal = this.get(sessionId);
    if (!goal || goal.status !== "active") return;
    this.#deps.followUp(sessionId, {
      prompt: goalContinuation(goal),
      note: goal.turns === 0 ? `Working toward the goal: ${goal.objective}` : `Goal not met yet; continuing (turn ${goal.turns + 1} of ${MAX_GOAL_TURNS})`,
    });
  }

  #describe(sessionId: string): string {
    const goal = this.get(sessionId);
    if (!goal) return "No goal set. Send /goal <criteria> to set one.";
    const turns = `${goal.turns} turn${goal.turns === 1 ? "" : "s"}`;
    return `Goal ${goal.status}: ${goal.objective} (${turns})`;
  }

  /** Tells every window the goal changed, with a row in the thread when there is something to say. */
  #changed(sessionId: string, note?: string): void {
    if (note) this.#note(sessionId, note);
    this.#deps.live.status(sessionId, "state");
  }

  /**
   * A row in the thread. Outside a turn it is framed as a momentary one: a
   * client reads a note as turn content and would otherwise hold the thread
   * "working" until a turn it never saw start ends.
   */
  #note(sessionId: string, text: string): void {
    const between = !this.#deps.running(sessionId);
    if (between) this.#deps.live.emit(sessionId, { type: "session-running", data: { running: true } });
    this.#deps.live.emit(sessionId, { type: "hook-message", data: text });
    if (between) this.#deps.live.emit(sessionId, { type: "session-running", data: { running: false } });
  }
}
