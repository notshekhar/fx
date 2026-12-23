import type { DatabaseConnection } from "~/loop/databases";

import type { SchemaTable } from "./api";
import { countEdits } from "./tableEdits";
import { loadTable, tableTabOf } from "./tableTabs";
import { useDatabaseWorkspace } from "./workspaceStore";

/** Shows a table with only the rows `where` picks. A tab with unsaved changes comes up as it is. */
export function openTableRows({ id, type }: DatabaseConnection, table: SchemaTable, where: string): void {
  const tabId = useDatabaseWorkspace.getState().openTable({ connectionId: id, schema: table.schema, table: table.name }, false);
  if (countEdits(tableTabOf(tabId).edits) > 0) return;
  void loadTable({ tabId, connectionId: id, type, table }, { where, sort: null, page: 0 });
}
