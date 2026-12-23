/**
 * The threads whose agent stopped to ask something, on any computer. The
 * thread list itself doesn't say: the questions are a list of their own
 * (loop/prompts.ts).
 */
import { useMemo } from "react";

import { clientThreadIdFor } from "../../loop/handlers/dispatch";
import { usePromptsBySession } from "../../loop/prompts";

export function useAskingThreads(): ReadonlySet<string> {
  const prompts = usePromptsBySession();
  return useMemo(() => new Set([...prompts.keys()].map((sessionId) => clientThreadIdFor(sessionId))), [prompts]);
}
