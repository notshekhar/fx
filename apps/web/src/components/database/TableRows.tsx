/** A table's rows to look through and change. */
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import type { CopiedRows } from "~/database/copyRows";
import { selectCell } from "~/database/gridSelection";
import { sqlTableName } from "~/database/sqlNames";
import { countEdits, NO_EDITS } from "~/database/tableEdits";
import { PAGE_ROWS } from "~/database/tableQuery";
import { changeTableTab } from "~/database/tableTabs";

import { MenuItem, MenuSeparator, MenuShortcut } from "../ui/menu";
import { DataGrid } from "./DataGrid";
import { EditsBar } from "./EditsBar";
import { CopyMenuItems, ExportMenu } from "./ExportMenu";
import { allOf, copyRows, type CopySource, selectedOf } from "./gridCopy";
import { IconButton } from "../workbench/IconButton";
import { modLabel } from "../workbench/shortcutLabel";
import { TableFooter } from "./TableFooter";
import { type TableGrid, type TableGridInput, useTableGrid } from "./useTableGrid";
import { ValuePane } from "./ValuePane";

/** The right-click menu over the selected cells. */
function RowsMenu({ grid, rowsOf, copySource, onInspect }: { grid: TableGrid; rowsOf: () => CopiedRows; copySource: CopySource; onInspect: () => void }) {
  const focus = grid.selection?.focus;
  if (!focus) return null;
  const follow = grid.followOf(focus);
  return (
    <>
      <MenuItem onClick={() => void copyRows(rowsOf(), "tsv", copySource)}>
        Copy <MenuShortcut>{modLabel("C")}</MenuShortcut>
      </MenuItem>
      <CopyMenuItems rowsOf={rowsOf} source={copySource} />
      <MenuSeparator />
      <MenuItem onClick={onInspect}>
        Show the whole value <MenuShortcut>Space</MenuShortcut>
      </MenuItem>
      <MenuItem disabled={grid.dirty} onClick={() => grid.filterBy(focus)}>
        Filter by this value
      </MenuItem>
      {follow ? <MenuItem onClick={follow}>Open the row this points to</MenuItem> : null}
      {grid.canChange(focus.row) ? (
        <>
          <MenuSeparator />
          <MenuItem disabled={!grid.canEdit(focus)} onClick={grid.clearSelected}>
            Set to NULL <MenuShortcut>⌫</MenuShortcut>
          </MenuItem>
          <MenuItem variant="destructive" onClick={grid.deleteSelected}>
            {grid.rows[focus.row]?.state === "deleted" ? "Keep the row" : "Delete the row"}
          </MenuItem>
        </>
      ) : null}
    </>
  );
}

function RowTools({ grid }: { grid: TableGrid }) {
  if (!grid.isTable) return null;
  const row = grid.selection?.focus.row;
  const canDelete = row !== undefined && grid.canChange(row);
  return (
    <>
      <IconButton label="Add a row" onClick={grid.addRow}>
        <PlusIcon />
      </IconButton>
      <IconButton
        disabled={!canDelete}
        label="Delete the selected rows"
        {...(row !== undefined && !canDelete ? { hint: "needs a primary key" } : {})}
        onClick={grid.deleteSelected}
      >
        <Trash2Icon />
      </IconButton>
    </>
  );
}

export function TableRows({ onSave, ...input }: TableGridInput & { onSave: () => void }) {
  const { connection, schema, table, source, state } = input;
  const grid = useTableGrid(input);
  const [inspecting, setInspecting] = useState(false);
  const { columns, rows, selection } = grid;
  const focus = selection?.focus;
  const focusColumn = focus && columns[focus.column];
  const copySource = { type: connection.type, table: sqlTableName(connection.type, table, schema.defaultSchema) };
  const all = () => allOf(columns, rows);
  const picked = () => selectedOf(all(), selection ?? selectCell({ row: 0, column: 0 }));

  return (
    <>
      {state.error ? (
        <p className="shrink-0 select-text whitespace-pre-wrap border-destructive/25 border-b bg-destructive/6 px-3 py-2 text-destructive text-xs">{state.error}</p>
      ) : null}
      <DataGrid
        columns={columns}
        editing={grid.isTable ? { canEdit: grid.canEdit, onEdit: grid.setCell, onClear: grid.clearSelected } : null}
        firstNumber={state.view.page * PAGE_ROWS + 1}
        followOf={grid.followOf}
        label={`${table.name} rows`}
        menu={<RowsMenu copySource={copySource} grid={grid} rowsOf={picked} onInspect={() => setInspecting(true)} />}
        rows={rows}
        selection={selection}
        sort={grid.sort}
        onCopy={() => void copyRows(picked(), "tsv", copySource)}
        onInspect={() => setInspecting((shown) => !shown)}
        onSelect={grid.select}
        onSort={grid.dirty ? null : grid.sortBy}
      />
      {inspecting && focus && focusColumn ? (
        <ValuePane
          cellKey={`${state.view.page}:${focus.row}:${focus.column}`}
          column={focusColumn}
          value={rows[focus.row]?.cells[focus.column]}
          onClose={() => setInspecting(false)}
          onEdit={grid.canEdit(focus) ? (value) => grid.setCell(focus, value) : null}
        />
      ) : null}
      {grid.dirty ? (
        <EditsBar
          count={countEdits(state.edits)}
          saving={state.saving}
          source={source}
          onDiscard={() => changeTableTab(source.tabId, { edits: NO_EDITS })}
          onSave={onSave}
        />
      ) : null}
      <TableFooter
        source={source}
        state={state}
        tools={
          <>
            <RowTools grid={grid} />
            <ExportMenu rowsOf={all} source={copySource} />
          </>
        }
        onPage={(page) => grid.load({ page })}
      />
    </>
  );
}
