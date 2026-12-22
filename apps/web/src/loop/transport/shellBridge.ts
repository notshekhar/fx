/**
 * Launching things outside the app.
 *
 * Deliberately generic: the editor table lives in the contracts, so the shell
 * only answers "does this command exist" and "run it" rather than keeping a
 * second copy of the list that would drift.
 */
export interface LoopShellBridge {
  which(commands: readonly string[]): Promise<Record<string, string | null>>;
  /** A null command means the OS file manager. */
  launch(
    command: string | null,
    args: readonly string[],
    target: string,
  ): Promise<{ ok: true } | { ok: false; error: string }>;
}
