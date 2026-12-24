/** Running a folder's requests one after another. */
import type { RunProgress, RunStatus } from "@oren/api-client";

import { errorText } from "~/lib/errorText";

import { onApiNews, sendApi } from "./client";
import { perTab } from "./perTab";

export interface Run {
  readonly runId: string;
  readonly running: boolean;
  readonly byPath: Readonly<Record<string, RunProgress>>;
  readonly error: string | null;
}

export interface RunOptions {
  readonly root: string;
  readonly paths: readonly string[];
  readonly stopOnFailure: boolean;
  readonly delayMs: number;
}

export const runs = perTab<Run>();

onApiNews("progress", (progress) => {
  const tabId = Object.entries(runs.all()).find(([, run]) => run.runId === progress.runId)?.[0];
  if (tabId) runs.change(tabId, (run) => ({ ...run, byPath: { ...run.byPath, [progress.path]: progress } }));
});

export async function startRun(tabId: string, options: RunOptions): Promise<void> {
  const runId = crypto.randomUUID();
  runs.set(tabId, { runId, running: true, byPath: {}, error: null });
  const finish = (error: string | null) => runs.change(tabId, (run) => (run.runId === runId ? { ...run, running: false, error } : run));
  try {
    await sendApi.run({ ...options, runId });
    finish(null);
  } catch (cause) {
    finish(errorText(cause));
  }
}

export function stopRun(tabId: string): void {
  const run = runs.get(tabId);
  if (run?.running) void sendApi.cancel(run.runId);
}

/** How many ended each way. */
export function countRun(run: Run): Readonly<Record<RunStatus, number>> {
  const counts = { pending: 0, running: 0, passed: 0, failed: 0, error: 0, skipped: 0 };
  for (const { status } of Object.values(run.byPath)) counts[status] += 1;
  return counts;
}
