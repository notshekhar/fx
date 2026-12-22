import { settlePromise } from "@loop/runtime/state/runtime";
import type { LocalApi } from "@loop/contracts";

/** Asks before deleting, when the settings want that. False means: do not delete. */
export async function mayDeleteThreads(
  api: LocalApi,
  askFirst: boolean,
  lines: readonly string[],
): Promise<boolean> {
  if (!askFirst) return true;
  const confirmed = await settlePromise(() => api.dialogs.confirm(lines.join("\n")));
  return confirmed._tag === "Success" && confirmed.value;
}
