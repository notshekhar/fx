/** Each connection's schema, read once and shared by the explorer, completion and table tabs. */
import { create } from "zustand";

import { errorText } from "~/lib/errorText";

import { browseSession, databaseApi, type DatabaseSchema, type SchemaTable } from "./api";
import { schemaKey } from "./explorerRows";
import { useDatabaseWorkspace } from "./workspaceStore";

export interface SchemaState {
  readonly loading: boolean;
  /** The last one read, which stays while a newer one loads. */
  readonly schema: DatabaseSchema | null;
  readonly error: string | null;
}

const UNREAD: SchemaState = { loading: false, schema: null, error: null };

const useSchemas = create<{ byConnection: Readonly<Record<string, SchemaState>> }>()(() => ({ byConnection: {} }));

function patch(connectionId: string, change: Partial<SchemaState>): void {
  useSchemas.setState(({ byConnection }) => ({
    byConnection: { ...byConnection, [connectionId]: { ...(byConnection[connectionId] ?? UNREAD), ...change } },
  }));
}

/** Connects and reads the schema again. */
export async function refreshSchema(connectionId: string): Promise<void> {
  const isFirst = !useSchemas.getState().byConnection[connectionId]?.schema;
  patch(connectionId, { loading: true, error: null });
  try {
    const schema = await databaseApi.schema(browseSession(connectionId));
    patch(connectionId, { schema, loading: false });
    // The tables people came for are in this one.
    if (isFirst && schema.defaultSchema) useDatabaseWorkspace.getState().setExpanded(schemaKey(connectionId, schema.defaultSchema), true);
  } catch (cause) {
    patch(connectionId, { error: errorText(cause), loading: false });
  }
}

/** Reads the schema unless it is read, being read, or has just failed. */
export function ensureSchema(connectionId: string): void {
  if (!useSchemas.getState().byConnection[connectionId]) void refreshSchema(connectionId);
}

/** The connection was edited: what was read may be another database's. */
export function forgetSchema(connectionId: string): void {
  useSchemas.setState(({ byConnection }) => {
    const { [connectionId]: _forgotten, ...rest } = byConnection;
    return { byConnection: rest };
  });
}

export function useSchema(connectionId: string): SchemaState {
  return useSchemas((state) => state.byConnection[connectionId] ?? UNREAD);
}

export function useAllSchemas(): Readonly<Record<string, SchemaState>> {
  return useSchemas((state) => state.byConnection);
}

export function tableIn(schema: DatabaseSchema | null, table: { schema: string; table: string }): SchemaTable | null {
  return schema?.tables.find((entry) => entry.schema === table.schema && entry.name === table.table) ?? null;
}
