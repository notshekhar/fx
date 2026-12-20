import type { GitStatus } from "../../loop/transport";

/**
 * Whether a status describes one index that per-file staging actions can drive.
 * An older shell reports no `changes`, so it gets no index view.
 */
export function hasIndexView(status: GitStatus | null | undefined): boolean {
  return status?.isRepo === true && status.changes !== undefined;
}
