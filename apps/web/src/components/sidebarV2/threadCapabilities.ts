import type { EnvironmentId, ServerConfig } from "@loop/contracts";
import type { SidebarThreadSummary } from "../../types";

export type ServerConfigs = ReadonlyMap<EnvironmentId, ServerConfig>;

/** Whether the thread's server can do this; an old or not yet loaded server cannot. */
export function threadSupports(
  serverConfigs: ServerConfigs,
  thread: SidebarThreadSummary,
  capability: "threadSettlement" | "threadSnooze" | "threadTitleRegeneration",
): boolean {
  return serverConfigs.get(thread.environmentId)?.environment.capabilities[capability] === true;
}
