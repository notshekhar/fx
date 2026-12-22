/** While a question from the agent is open, on a phone and off it. */
export const CUSTOM_ANSWER_HINT =
  "Type your own answer, or leave this blank to use the selected option";

const idleHint = ({ reply, follow }: { reply: string | null; follow: string | null }): string =>
  [reply && `${reply} to reply`, follow && `${follow} to follow`].filter(Boolean).join(" · ");
/** A new thread has nothing to reply to or follow yet. */
const NEW_THREAD_HINT = "What should we work on?";

/**
 * What the empty input says, in Delta's words: at rest, how to reach the
 * input and follow the reply — shown with the caret in it too, as Delta does;
 * while a turn runs and the input has the caret, how to stop it.
 */
function deltaInputHint({
  newThread,
  focused,
  running,
  queued,
  sendKey,
  replyKey,
  followKey,
}: {
  newThread: boolean;
  focused: boolean;
  running: boolean;
  queued: number;
  sendKey: string;
  /** The shortcuts as they are set now; null for one taken away. */
  replyKey: string | null;
  followKey: string | null;
}): string {
  if (!running || !focused) return newThread && !running ? NEW_THREAD_HINT : idleHint({ reply: replyKey, follow: followKey });
  if (queued > 0) {
    return `${sendKey} to interrupt and send ${queued === 1 ? "the queued message" : `${queued} queued messages`} · Esc to stop`;
  }
  return "Esc to stop";
}

/** The empty input's text: what the composer is waiting for, else `deltaInputHint`. */
export function composerPlaceholder(state: {
  approval: { detail?: string | undefined } | null;
  isAnsweringQuestion: boolean;
  isRefiningPlan: boolean;
  projectSelectionRequired: boolean;
  noProviderAvailable: boolean;
  hint: Parameters<typeof deltaInputHint>[0];
}): string {
  if (state.approval) return state.approval.detail ?? "Resolve this approval request to continue";
  if (state.isAnsweringQuestion) return CUSTOM_ANSWER_HINT;
  if (state.isRefiningPlan) {
    return "Add feedback to refine the plan, or leave this blank to implement it";
  }
  if (state.projectSelectionRequired) return "Choose a project above to start a thread";
  if (state.noProviderAvailable) return "Enable a provider in Settings to send a message";
  return deltaInputHint(state.hint);
}
