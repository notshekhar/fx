/**
 * A thread's background shells: commands its agent started and left running.
 *
 * oren core keeps the list per thread (`session.shells`) and sends the whole
 * list again as a `shells` event part whenever it changes — a shell starts,
 * or finishes long after the turn that started it. Output lives in a file
 * the agent writes; `session.shellOutput` reads its tail.
 */
import { useEffect, useState, useSyncExternalStore } from "react";

import { keepReading } from "./everywhere";
import { loopCall, onLoopEvent } from "./transport";

export interface BackgroundShell {
  readonly id: string;
  readonly command: string;
  readonly description?: string;
  readonly startedAt: number;
  readonly running: boolean;
  readonly exitCode: number | null;
}

/** How often an open shell's output is read again while it runs. */
const OUTPUT_POLL_MS = 1500;

function shellsOfPart(part: unknown): readonly BackgroundShell[] | null {
  const record = part as { type?: unknown; data?: { items?: unknown } } | null;
  if (record?.type !== "shells" || !Array.isArray(record.data?.items)) return null;
  return record.data.items as BackgroundShell[];
}

/** The thread's shells, loaded once and kept current by its events. */
export function useBackgroundShells(sessionId: string | null): readonly BackgroundShell[] {
  const [shells, setShells] = useState<readonly BackgroundShell[]>([]);

  useEffect(() => {
    setShells([]);
    if (!sessionId) return;
    let live = true;
    const stop = onLoopEvent((event) => {
      if (event.sessionId !== sessionId) return;
      const next = shellsOfPart(event.part);
      if (next) setShells(next);
    });
    loopCall<readonly BackgroundShell[]>("session.shells", { sessionId })
      .then((list) => live && setShells(list))
      .catch(() => undefined);
    return () => {
      live = false;
      stop();
    };
  }, [sessionId]);

  return shells;
}

/** Asks oren core to end a running shell's process group (core/shellStop.ts). */
export async function stopBackgroundShell(
  sessionId: string,
  shellId: string,
): Promise<"stopped" | "not-found"> {
  try {
    const result = await loopCall<{ outcome: "stopped" | "not-found" }>("session.stopShell", {
      sessionId,
      shellId,
    });
    return result.outcome;
  } catch {
    return "not-found";
  }
}

/** The tail of one shell's output, re-read while it is still running. */
export function useShellOutput(sessionId: string, shell: BackgroundShell | null): string {
  const [output, setOutput] = useState("");
  const shellId = shell?.id;
  const running = shell?.running === true;

  useEffect(() => {
    setOutput("");
    if (!shellId) return;
    let live = true;
    const read = () =>
      loopCall<{ output: string }>("session.shellOutput", { sessionId, shellId })
        .then((result) => live && setOutput(result.output))
        .catch(() => undefined);
    void read();
    const timer = running ? setInterval(read, OUTPUT_POLL_MS) : undefined;
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [sessionId, shellId, running]);

  return output;
}

/*
 * Which threads have a shell still running — for the sidebar and the thread
 * title, which mark such threads the way Delta does. One subscription for the
 * whole app: loaded once, then kept current by every thread's `shells` parts.
 */
let runningBySession: Readonly<Record<string, number>> = {};
const runningListeners = new Set<() => void>();
let runningStarted = false;

function commitRunning(next: Readonly<Record<string, number>>): void {
  runningBySession = next;
  for (const listener of runningListeners) listener();
}

function setRunning(sessionId: string, count: number): void {
  if ((runningBySession[sessionId] ?? 0) === count) return;
  const next = { ...runningBySession };
  if (count > 0) next[sessionId] = count;
  else delete next[sessionId];
  commitRunning(next);
}

/** Every thread's count, except those that changed while the answer was on its way. */
function replaceRunning(counts: Readonly<Record<string, number>>, changedSince: ReadonlySet<string>): void {
  const older = Object.entries(counts).filter(([id]) => !changedSince.has(id));
  const newer = Object.entries(runningBySession).filter(([id]) => changedSince.has(id));
  commitRunning(Object.fromEntries([...older, ...newer]));
}

function startRunningShells(): void {
  if (runningStarted) return;
  runningStarted = true;
  const noteChange = keepReading(() => loopCall<Record<string, number>>("session.shellsRunning", {}), replaceRunning);
  onLoopEvent((event) => {
    const shells = shellsOfPart(event.part);
    if (!shells || !event.sessionId) return;
    noteChange(event.sessionId);
    setRunning(event.sessionId, shells.filter((shell) => shell.running).length);
  });
}

function subscribeRunning(listener: () => void): () => void {
  startRunningShells();
  runningListeners.add(listener);
  return () => runningListeners.delete(listener);
}

/** How many background shells are running in loop session `sessionId`. */
export function useRunningShellCount(sessionId: string | null): number {
  return useSyncExternalStore(
    subscribeRunning,
    () => (sessionId ? (runningBySession[sessionId] ?? 0) : 0),
    () => 0,
  );
}
