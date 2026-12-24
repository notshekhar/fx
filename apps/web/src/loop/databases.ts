/**
 * Settings → Databases, as oren core keeps them (`database.*`,
 * apps/desktop/src/core/handlers/databases.ts). Agents query them with oren's
 * `sql` tool, as far as each one's `agentAccess` goes.
 *
 * Core never sends a password back, only whether there is one; an edit or a
 * test that leaves it blank uses the saved one.
 */
import { useCallback, useState } from "react";

import { useMachineRead } from "./machineReads";
import { loopCall } from "./transport";

export type DatabaseType = "postgres" | "mysql" | "redshift" | "sqlite";
/** What agents may do on a connection; the person may always do both. */
export type AgentAccess = "read" | "full";

export const DATABASE_LABEL: Readonly<Record<DatabaseType, string>> = {
  postgres: "Postgres",
  mysql: "MySQL",
  redshift: "Redshift",
  sqlite: "SQLite",
};

/** SQLite has only `database`, the path of its file; host, port and user are blank. */
interface DatabaseFields {
  readonly title: string;
  readonly type: DatabaseType;
  readonly host: string;
  readonly port: number;
  readonly database: string;
  readonly user: string;
  readonly ssl: boolean;
  readonly agentAccess: AgentAccess;
}

export interface DatabaseConnection extends DatabaseFields {
  readonly id: string;
  readonly hasPassword: boolean;
}

export interface DatabaseInput extends DatabaseFields {
  readonly password: string;
  /** Start a SQLite file that isn't there. */
  readonly create?: boolean;
}

export function useDatabases() {
  const [connections, setConnections] = useState<readonly DatabaseConnection[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setConnections(await loopCall<readonly DatabaseConnection[]>("database.list"));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, []);

  useMachineRead(reload);

  return { connections, error, reload };
}

export const databaseActions = {
  add: (input: DatabaseInput) => loopCall<DatabaseConnection>("database.add", { ...input }),
  update: (id: string, input: DatabaseInput) => loopCall<DatabaseConnection>("database.update", { ...input, id }),
  remove: (id: string) => loopCall("database.remove", { id }),
  /** Rejects with what went wrong. `id`: the saved connection whose password a blank one stands for. */
  test: (input: DatabaseInput, id?: string) => loopCall("database.test", { ...input, ...(id ? { id } : {}) }),
};
