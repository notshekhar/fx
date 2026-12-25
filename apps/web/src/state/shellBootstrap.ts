import {
  connectionProjectionPhase,
  type SupervisorConnectionState,
} from "@loop/runtime/connection";

export interface EnvironmentShellProgress {
  readonly hasSnapshot: boolean;
  readonly connection: SupervisorConnectionState;
}

/** Whether every computer has shown its projects and threads, or won't be showing them soon. */
export function shellsBootstrapped(shells: ReadonlyArray<EnvironmentShellProgress>): boolean {
  // This computer is always listed, so an empty list is one not read yet.
  return shells.length > 0 && shells.every(isSettled);
}

function isSettled({ hasSnapshot, connection }: EnvironmentShellProgress): boolean {
  if (hasSnapshot) return true;
  // Every listed computer is connected to at once: "available" is the moment before that starts.
  if (connection.phase === "available") return false;
  if (connectionProjectionPhase(connection) !== "disconnected") return false;
  // A retrying environment is only transiently disconnected; give it its
  // first retries before letting the landing settle without its snapshot.
  return !(connection.phase === "backoff" && connection.desired && connection.attempt <= 2);
}
