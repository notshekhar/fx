import type { GitStatus } from "../../loop/transport";

/**
 * Whether a status describes one index that per-file staging actions can drive.
 *
 * A workspace root reports no `changes`: staging is an operation on one index
 * and a folder of repositories has none. Each repository in it gets its own
 * view instead — the same reason `changes` is empty rather than a merge of the
 * children.
 */
export function hasIndexView(status: GitStatus | null | undefined): boolean {
  return status?.isRepo === true && status.isWorkspaceRoot !== true && status.changes !== undefined;
}
