/**
 * One thing a subagent did, as it happens.
 *
 * The terminal renders these inside the task tool's own box — a `> tool args`
 * line per call, the agent's prose in between — and that nesting is the whole
 * point of the row: a `task` that only says "running" for two minutes tells
 * you nothing about whether it is stuck. loop already emits every piece
 * (`subagent-tool`, `subagent-delta`); nothing here needed a new event.
 */
export type LiveSubagentStep =
  /** `summary` is the pre-formatted argument line a REPLAYED run carries
   * (loop's persisted `subagent` entry stores a summary, not the raw input);
   * a live run carries `input` and the row formats it itself. */
  | { readonly kind: "tool"; readonly name: string; readonly input?: unknown; readonly summary?: string }
  | { kind: "text"; text: string }
  | { readonly kind: "thinking"; readonly text: string };

/** One checklist item; mirrors core's `TodoItem` (tools/todo.ts). */
export interface LiveTodo {
  readonly content: string;
  readonly status: "pending" | "in_progress" | "completed" | "cancelled";
  /** Present-continuous label shown while in progress ("Adding middleware"). */
  readonly activeForm?: string;
}

export interface LiveToolCall {
  readonly id: string;
  name: string;
  input: unknown;
  output?: unknown;
  error?: unknown;
  done: boolean;
  /**
   * Raw JSON of the input as it streams, before `tool-call` delivers it parsed.
   * Only write/edit/plan buffer it — the same set the terminal buffers — and
   * it is what the live file-content preview is rendered from.
   */
  inputBuffer?: string;
  /**
   * The input came from `tool-input-updated`, i.e. a hook rewrote it.
   *
   * MEASURED on a real turn: a hook turned `cat poem.txt` into
   * `rtk read poem.txt`, and because the raw `tool-call` part lands after the
   * rewrite and carries the model's ORIGINAL arguments, the row showed a
   * command that never ran. The rewritten input is the one that executes, so
   * it wins.
   */
  inputFromHook?: boolean;
  /** Subagent (task) live state, from the `subagent-*` events. */
  agent?: string;
  statusText?: string;
  steps?: number;
  usd?: number;
  /** What the subagent has done so far, newest last. */
  activity?: LiveSubagentStep[];
  /** Steps dropped off the front of `activity` by the cap. */
  droppedActivity?: number;
  startedAt: number;
  /** Position in the turn; see `seq` on LiveTurn. */
  seq: number;
  endedAt?: number;
}

/**
 * One reasoning block.
 *
 * A turn can think more than once — before a tool, then again after its result
 * — and the terminal renders each as its own `◆ Thought for 1.2s` row. Holding
 * them as blocks rather than one concatenated string is what makes that, and
 * the duration, possible.
 */
export interface LiveThinking {
  text: string;
  startedAt: number;
  /** Position in the turn; see `seq` on LiveTurn. */
  seq: number;
  endedAt?: number;
}

/**
 * A run of assistant text, and when it started.
 *
 * One turn writes text more than once — a line before a tool, the summary
 * after it — and the terminal prints each run where it happened. Held as
 * separate runs so the transcript can too; concatenating them into one block
 * forces the whole reply to render either above or below every tool call.
 */
export interface LiveText {
  text: string;
  startedAt: number;
  /** Position in the turn; see `seq` on LiveTurn. */
  seq: number;
  /** Cleared when a tool interrupts, so later text starts a new run. */
  open: boolean;
}

/**
 * A compaction, live.
 *
 * loop compacts either on its own (`autoCompactThreshold`, mid-turn) or
 * because someone asked (`session.compact`), and both announce themselves with
 * `compact-start`/`compact-end`. It matters visibly: the summary REPLACES
 * everything before the cut in the model's context, so a conversation that
 * silently loses its earlier half looks like the agent forgetting.
 */
export interface LiveCompaction {
  /** loop's own word: `auto` or `manual`. */
  readonly reason: string;
  running: boolean;
  summary?: string;
  tokensBefore?: number;
  tokensAfter?: number;
  /** Cancelled or failed — no summary was written. */
  aborted?: boolean;
  /** Why it failed, when it did; the turn carried on uncompacted. */
  error?: string;
  /** Position in the turn; see `seq` on LiveTurn. */
  readonly seq: number;
  readonly startedAt: number;
}

/**
 * A line a hook wrote, live.
 *
 * Hooks run on the user's own machine and speak to the user — "formatter
 * rewrote 3 files", "blocked: do not touch main". The terminal prints each
 * into the transcript (`history.addHook`); the app dropped the event, so a
 * hook that silently rewrote or refused a tool call left no trace at all.
 */
export interface LiveHook {
  readonly text: string;
  /** Position in the turn; see `seq` on LiveTurn. */
  readonly seq: number;
  readonly startedAt: number;
}

/**
 * Spend and context as of the turn's most recent step.
 *
 * `breakdown` is the tracker's running SESSION total, not this step's slice —
 * `CostTracker.add` returns the accumulated figure — so it is exactly what the
 * usage readout shows, without a re-read. `usage` is the step's own block, and
 * its `inputTokens` is the size of the prompt that step sent, which is the
 * closest thing to "how full is the context right now" available mid-turn.
 */
export interface LiveUsage {
  readonly usd?: number;
  readonly estimated?: boolean;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly cachedInputTokens?: number;
  /** Prompt + completion of the last step — the live context estimate. */
  readonly contextTokens?: number;
}

/** A question the agent is waiting on, from loop's `ask` event. */
export interface LiveAsk {
  readonly askId: string;
  readonly questions: readonly {
    readonly question: string;
    readonly header: string;
    readonly options: readonly { readonly label: string; readonly description: string }[];
    readonly multiSelect?: boolean;
  }[];
}

/** One answer an approval prompt offers, as loop words it (approvalChoices in core). */
export interface LiveApprovalChoice {
  readonly decision: "once" | "always" | "never" | "deny";
  readonly label: string;
  readonly description: string;
}

/** A prompt the agent is waiting on, from loop's `approval` event. */
export interface LiveApproval {
  readonly approvalId: string;
  /** bash · path (file access) · plan · exit-plan · tool (a native agent's own tool). */
  readonly kind: string;
  /** The command, the file path, the plan, or the agent's tool call. */
  readonly command: string;
  readonly patterns: readonly string[];
  readonly title?: string;
  readonly choices: readonly LiveApprovalChoice[];
}

export interface LiveTurn {
  /** Assistant text runs, in the order they were written. */
  readonly texts: LiveText[];
  /** Reasoning blocks in the order loop reported them. */
  readonly thinking: LiveThinking[];
  /** Tool calls in the order loop reported them. */
  readonly tools: LiveToolCall[];
  /** Set when the turn ended with an error. */
  error?: string;
  /** Post-turn recap, when recaps are enabled. Arrives after `finish`. */
  recap?: string;
  /** Set while the agent is waiting on an answer; cleared when one is sent. */
  ask?: LiveAsk;
  /** Prompts waiting on a decision, oldest first; each leaves when answered. */
  approvals?: LiveApproval[];
  /** Compactions during this turn, in order. */
  readonly compactions: LiveCompaction[];
  /** Hook output during this turn, in order. */
  readonly hooks: LiveHook[];
  /** Spend and context as of the latest `step-usage`. */
  usage?: LiveUsage;
  /**
   * The agent's checklist, as of its most recent `todo` write.
   *
   * Current state, not history: every write REPLACES the whole list (the tool
   * has no ids and no diff ops — the model just restates it), so only the
   * latest matters. That is also why it is a field rather than an array of
   * events, and why the CLI pins one panel instead of logging each write.
   */
  todos?: readonly LiveTodo[];
  running: boolean;
  /** Bumped on every mutation, so a reader can tell "changed" from "same". */
  revision: number;
  /**
   * Bumped only by events that can add to loop's PERSISTED transcript.
   *
   * `text-delta`, `reasoning-delta` and `tool-input-delta` are pure overlay:
   * they extend a block this file already holds, and loop writes nothing to
   * the session until the message they belong to is complete. Every other
   * event either closes a message or is one.
   *
   * That distinction is what lets `thread.ts` reuse the history it already
   * fetched instead of re-reading the whole transcript twelve times a second
   * while the model thinks — which is the entire cost of rendering a long
   * reasoning stream, since the transcript is megabytes and the deltas are
   * bytes.
   */
  historyRevision: number;
  /**
   * Handed to each block as it is created, so the three arrays can be merged
   * back into arrival order.
   *
   * Wall-clock time cannot do this: several events routinely land in the same
   * millisecond, and sorting on it then falls back to which array was walked
   * first — which rendered every text run before every tool call regardless of
   * what happened.
   */
  seq: number;
  startedAt: string;
  /**
   * Epoch ms of the last event applied — the turn's pulse.
   *
   * `running` closes only on `finish`/`error`, so a turn whose end never
   * reaches this client stays "running" forever: the composer keeps its Stop
   * button and the transcript keeps counting "Working for 12m". Nothing else
   * can notice, because `threadStream` only rebuilds when a live turn CHANGES —
   * a turn that has stopped changing stops being re-examined.
   *
   * This is what lets the watchdog tell "the model is thinking" (silent, but
   * loop still says running) from "the end was lost" (silent, and loop says
   * idle). See `liveTurnIsQuiet`.
   */
  lastEventAt: number;
}
