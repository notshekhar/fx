/**
 * A thread's background shells: commands its agent started and left running.
 *
 * fx core keeps the list per thread (`session.shells`) and sends the whole
 * list again as a `shells` event part whenever it changes — a shell starts,
 * or finishes long after the turn that started it. Output lives in a file
 * the agent writes; `session.shellOutput` reads its tail.
 */
import { useEffect, useState } from "react";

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
