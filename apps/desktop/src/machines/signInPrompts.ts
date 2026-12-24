/**
 * What an agent asks while signing in, on another machine. Core files it under
 * the agent, and two machines can have the same agent, so here it is filed
 * under the machine too (the window's `agentPromptSession` in loop/agents.ts).
 */
import { isAgentPromptSession, type Notification } from "../core/index.js";

const sessionOn = (machineId: string, sessionId: string) => `${sessionId}@${machineId}`;

/** An open question as the window knows it. */
export function promptFrom<T extends { readonly sessionId: string }>(machineId: string, prompt: T): T {
  return isAgentPromptSession(prompt.sessionId) ? { ...prompt, sessionId: sessionOn(machineId, prompt.sessionId) } : prompt;
}

/** A machine's news as the window hears it. */
export function newsFrom(machineId: string, note: Notification): Notification {
  if (note.method !== "agents.event") return note;
  const { sessionId, part } = note.params as { sessionId: string; part: { type: string; data?: object } };
  const filed = sessionOn(machineId, sessionId);
  const data = part.data && "sessionId" in part.data ? { ...part.data, sessionId: filed } : part.data;
  return { ...note, params: { sessionId: filed, part: { ...part, data } } };
}
