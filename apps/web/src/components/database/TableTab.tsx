/** One table: its rows, or its structure. */
import { RefreshCwIcon } from "lucide-react";
import { type KeyboardEvent, useEffect, useState } from "react";

import type { DatabaseSchema, SchemaTable } from "~/database/api";
import { refreshSchema } from "~/database/schemaStore";
import { countEdits } from "~/database/tableEdits";
import { loadTable, saveEdits, type TableSource, useTableTab } from "~/database/tableTabs";
import { type TableTab as TableTabData, useDatabaseWorkspace } from "~/database/workspaceStore";
import type { DatabaseConnection } from "~/loop/databases";

import { reportSettingsError } from "../settings/settingsErrors";
import { Segmented } from "../ui/segmented";
import { IconButton } from "../workbench/IconButton";
import { hasMod } from "../workbench/shortcutLabel";
import { TableFilterBar } from "./TableFilterBar";
import { SAVE_FIRST } from "./TableFooter";
import { TableRows } from "./TableRows";
import { TableStructure } from "./TableStructure";

const VIEWS = [
  { value: "data", label: "Data" },
  { value: "structure", label: "Structure" },
] as const;

export function TableTab({ tab, connection, schema, table }: { tab: TableTabData; connection: DatabaseConnection; schema: DatabaseSchema; table: SchemaTable }) {
  const [mode, setMode] = useState<(typeof VIEWS)[number]["value"]>("data");
  const state = useTableTab(tab.id);
  const { view, page, loading, error, saving } = state;
  const source: TableSource = { tabId: tab.id, connectionId: connection.id, type: connection.type, table };
  const dirty = countEdits(state.edits) > 0;

  const unread = page === null && !loading && error === null;
  useEffect(() => {
    if (unread) void loadTable({ tabId: tab.id, connectionId: connection.id, type: connection.type, table }, view);
  }, [unread, tab.id, connection.id, connection.type, table, view]);

  const save = () => {
    if (dirty && !saving) void saveEdits(source).catch((cause) => reportSettingsError("Nothing was saved", cause));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (!hasMod(event) || event.key !== "s") return;
    event.preventDefault();
    save();
  };
  const refresh = () => void (mode === "data" ? loadTable(source, { ...view }) : refreshSchema(connection.id));
  return (
    <div className="flex min-h-0 flex-1 flex-col" onKeyDown={onKeyDown}>
      <div className="flex h-9 shrink-0 items-center gap-2 border-border/60 border-b px-2">
        <Segmented options={VIEWS} value={mode} onChange={setMode} />
        {mode === "data" ? (
          <TableFilterBar
            columns={table.columns}
            disabled={dirty}
            type={connection.type}
            where={view.where}
            onFilter={(where) => void loadTable(source, { ...view, where, page: 0 })}
          />
        ) : (
          <span className="flex-1" />
        )}
        <IconButton disabled={dirty && mode === "data"} label="Refresh" {...(dirty ? { hint: SAVE_FIRST } : {})} onClick={refresh}>
          <RefreshCwIcon />
        </IconButton>
      </div>
      {mode === "data" ? (
        <TableRows connection={connection} schema={schema} source={source} state={state} table={table} onSave={save} />
      ) : (
        <TableStructure
          connectionId={connection.id}
          schema={schema}
          table={table}
          onOpenTable={(other) => useDatabaseWorkspace.getState().openTable(other, false)}
        />
      )}
    </div>
  );
}
