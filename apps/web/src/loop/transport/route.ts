/**
 * Which machine answers a call, and whose news is heard: the one place that
 * decides it. A feature only calls `loopCall` and `onLoopEvent`; it follows the
 * machine oren is showing without knowing there is more than one.
 *
 * What is listed here is the exception. Anything new follows the machine shown.
 */
import type { LoopEvent, LoopHost } from "./host";

/** This computer's own, whichever machine is shown: its window, its keys and its list of machines. */
const OWN_AREAS: ReadonlySet<string> = new Set(["machines", "clientSettings", "keybindings", "server"]);

/** Asked here and answered for every machine at once, or for the one that has the thing named. */
const EVERYWHERE: ReadonlySet<string> = new Set([
  "session.prompts",
  "session.respond",
  "session.shellsRunning",
  "artifact.get",
  "thread.filesIn",
]);

/** About a thread when they name one: the desktop app sends those to wherever it runs. */
const THREAD_AREAS: ReadonlySet<string> = new Set(["session", "thread", "goal", "limit", "checkpoint", "usage"]);

/** News only this computer's own core has a say in. */
const OWN_NEWS: ReadonlySet<string> = new Set(["machines", "client-setting", "keybindings"]);

let shown: LoopHost | null = null;

/** The other machine oren goes to; null for this one. Only loop/currentMachine.ts calls this. */
export function showHost(host: LoopHost | null): void {
  shown = host;
}

/** The host a call goes to; null for this computer's own. */
export function hostForCall(method: string, params: Readonly<Record<string, unknown>>): LoopHost | null {
  const area = method.slice(0, method.indexOf("."));
  if (OWN_AREAS.has(area) || EVERYWHERE.has(method)) return null;
  if (THREAD_AREAS.has(area) && typeof params["sessionId"] === "string") return null;
  return shown;
}

/** Whether to pass on an event from another machine, or from this computer (`machineId` null). */
export function isHeard({ sessionId, part }: LoopEvent, machineId: string | null): boolean {
  // Threads are followed wherever they run.
  if (sessionId !== "") return true;
  const type = (part as { readonly type?: unknown } | null)?.type;
  if (typeof type === "string" && OWN_NEWS.has(type)) return machineId === null;
  return machineId === (shown?.id ?? null);
}
