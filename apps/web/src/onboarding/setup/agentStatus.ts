/** What an agent's row says while it gets ready, and how much of the way it has come. */
import type { AgentRow } from "../../loop/agents";

export type AgentStatus = Pick<AgentRow, "state" | "busy" | "downloaded" | "error" | "authMethods">;

/** What is left once every byte is here: unpacking and a first start. */
const DOWNLOAD_SHARE = 0.95;

/** `checking`: asked just now whether it runs and is signed in, and not answered yet. */
export function statusText({ state, busy, downloaded }: AgentStatus, checking: boolean): string {
  if (busy && downloaded !== undefined) return downloaded < 1 ? `${Math.floor(downloaded * 100)}%` : "Unpacking…";
  if (busy) return busy;
  if (checking) return "Checking…";
  if (state === "error") return "Not ready";
  return state === "signed-out" ? "Sign in" : "Ready";
}

/** 0 to 1. The ring around the planet shows the mean of these. */
export function arrivedPart({ busy, downloaded }: AgentStatus, checking: boolean): number {
  if (downloaded !== undefined) return downloaded * DOWNLOAD_SHARE;
  return busy || checking ? 0 : 1;
}

export type AgentAction = { readonly label: string } & ({ readonly methodId: string } | { readonly retry: true });

/**
 * Codex's sign-ins that ask for a key or show a code to type in: only oren's
 * own window has the cards for that (PromptCards).
 */
const NEEDS_PROMPT: ReadonlySet<string> = new Set(["api-key", "chat-gpt-device-code"]);

/** What the person can do about it, as buttons under the row. */
export function actionsFor({ state, busy, authMethods }: AgentStatus, checking: boolean): readonly AgentAction[] {
  if (busy || checking) return [];
  if (state === "error") return [{ label: "Try again", retry: true }];
  if (state !== "signed-out") return [];
  return authMethods.filter(({ id }) => !NEEDS_PROMPT.has(id)).map(({ id, name }) => ({ label: name, methodId: id }));
}
