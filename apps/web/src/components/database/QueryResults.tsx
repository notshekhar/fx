/** What a query tab's last run came back with: one tab per statement, rows in a grid. */
import { CircleAlertIcon, CircleCheckIcon, InfoIcon, TableIcon } from "lucide-react";
import { useMemo, useState } from "react";

import type { ErrorResult, RowsResult, StatementResult } from "~/database/api";
import { type GridSelection, selectCell } from "~/database/gridSelection";
import { changeRun, type QueryRun } from "~/database/queryRuns";
import { nextSort, type RowSort, sortRows } from "~/database/sortRows";
import type { ShownRow } from "~/database/tableEdits";
import { cn } from "~/lib/utils";
import type { DatabaseType } from "~/loop/databases";

import { MenuItem, MenuSeparator, MenuShortcut } from "../ui/menu";
import { Spinner } from "../ui/spinner";
import { DataGrid } from "./DataGrid";
import { CopyMenuItems, ExportMenu } from "./ExportMenu";
import { allOf, copyRows, selectedOf } from "./gridCopy";
import { duration, plural } from "./resultText";
import { modLabel } from "../workbench/shortcutLabel";
import { ValuePane } from "./ValuePane";

function summary(result: StatementResult): string {
  if (result.kind === "error") return "Failed";
  if (result.kind === "rows") return `${result.rows.length.toLocaleString()}${result.more ? "+" : ""} ${result.rows.length === 1 && !result.more ? "row" : "rows"}`;
  return result.affected === null ? result.command || "Done" : `${result.command} ${plural(result.affected, "row")}`;
}

function ResultIcon({ kind }: { kind: StatementResult["kind"] }) {
  if (kind === "error") return <CircleAlertIcon className="size-3.5 shrink-0 text-destructive" />;
  if (kind === "rows") return <TableIcon className="size-3.5 shrink-0" />;
  return <CircleCheckIcon className="size-3.5 shrink-0 text-success" />;
}

function ResultTabs({ run, onShow }: { run: QueryRun; onShow: (index: number) => void }) {
  return (
    <div className="flex h-8 shrink-0 items-center gap-1 overflow-x-auto border-border/60 border-b px-2 [scrollbar-width:none]" role="tablist">
      {run.results.map((result, index) => (
        <button
          key={index}
          aria-selected={index === run.activeResult}
          className={cn(
            "flex h-6 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs",
            index === run.activeResult ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
          )}
          role="tab"
          title={run.statements[result.statement]?.text.slice(0, 300)}
          type="button"
          onClick={() => onShow(index)}
        >
          <ResultIcon kind={result.kind} />
          {summary(result)}
        </button>
      ))}
    </div>
  );
}

const SAME_ROW: Omit<ShownRow, "cells"> = { state: "same", changedColumns: new Set() };

function RowsView({ result, type }: { result: RowsResult & { durationMs: number }; type: DatabaseType }) {
  const [sort, setSort] = useState<RowSort | null>(null);
  const [selection, setSelection] = useState<GridSelection | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const rows = useMemo(() => sortRows(result.rows, sort).map((cells): ShownRow => ({ ...SAME_ROW, cells })), [result, sort]);
  const { columns } = result;
  const source = { type, table: "result" };
  const all = () => allOf(columns, rows);
  const selected = () => selectedOf(all(), selection ?? selectCell({ row: 0, column: 0 }));
  const focus = selection?.focus;

  return (
    <>
      <DataGrid
        columns={columns}
        editing={null}
        followOf={null}
        label="Query result"
        menu={
          <>
            <MenuItem onClick={() => void copyRows(selected(), "tsv", source)}>
              Copy <MenuShortcut>{modLabel("C")}</MenuShortcut>
            </MenuItem>
            <CopyMenuItems rowsOf={selected} source={source} />
            <MenuSeparator />
            <MenuItem onClick={() => setInspecting(true)}>
              Show the whole value <MenuShortcut>Space</MenuShortcut>
            </MenuItem>
          </>
        }
        rows={rows}
        selection={selection}
        sort={sort}
        onCopy={() => void copyRows(selected(), "tsv", source)}
        onInspect={() => setInspecting((shown) => !shown)}
        onSelect={setSelection}
        onSort={(column) => setSort((before) => nextSort(before, column))}
      />
      {inspecting && focus && columns[focus.column] ? (
        <ValuePane
          cellKey={`${focus.row}:${focus.column}`}
          column={columns[focus.column]!}
          value={rows[focus.row]?.cells[focus.column]}
          onClose={() => setInspecting(false)}
          onEdit={null}
        />
      ) : null}
      <div className="flex h-8 shrink-0 items-center gap-2 border-border/60 border-t pr-1.5 pl-3 text-[11.5px] text-muted-foreground tabular-nums">
        <span>{result.more ? `First ${plural(rows.length, "row")}` : plural(rows.length, "row")}</span>
        <span className="text-muted-foreground/50">·</span>
        <span>{duration(result.durationMs)}</span>
        {result.more ? <span className="truncate text-muted-foreground/70">Raise the limit above for more.</span> : null}
        <span className="flex-1" />
        <ExportMenu rowsOf={all} source={source} />
      </div>
    </>
  );
}

function Message({ tone, title, children }: { tone: "error" | "done"; title: string; children?: React.ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-auto p-3">
      <div
        className={cn(
          "flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-[13px]",
          tone === "error" ? "border-destructive/25 bg-destructive/6" : "border-border/60 bg-muted/30",
        )}
      >
        <span className="mt-0.5">
          <ResultIcon kind={tone} />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="select-text whitespace-pre-wrap break-words">{title}</p>
          {children}
        </div>
      </div>
    </div>
  );
}

function ErrorView({ error }: { error: ErrorResult }) {
  return (
    <Message title={error.message} tone="error">
      {error.hint ? <p className="select-text text-muted-foreground text-xs">Hint: {error.hint}</p> : null}
    </Message>
  );
}

function ResultBody({ result, type }: { result: StatementResult; type: DatabaseType }) {
  if (result.kind === "error") return <ErrorView error={result} />;
  if (result.kind === "rows") return <RowsView result={result} type={type} />;
  return (
    <Message title={result.affected === null ? `${result.command || "Statement"} done` : `${plural(result.affected, "row")} changed`} tone="done">
      <p className="text-muted-foreground text-xs">{duration(result.durationMs)}</p>
    </Message>
  );
}

function Notices({ notices }: { notices: readonly string[] }) {
  if (notices.length === 0) return null;
  return (
    <div className="max-h-24 shrink-0 space-y-0.5 overflow-auto border-border/60 border-b px-3 py-1.5 text-muted-foreground text-xs">
      {notices.map((notice, index) => (
        <p key={index} className="flex select-text items-start gap-1.5">
          <InfoIcon className="mt-px size-3.5 shrink-0" />
          <span className="min-w-0 whitespace-pre-wrap break-words">{notice}</span>
        </p>
      ))}
    </div>
  );
}

export function QueryResults({ tabId, run, type }: { tabId: string; run: QueryRun; type: DatabaseType }) {
  const result = run.results[run.activeResult];
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {run.running ? (
        <div className="absolute inset-x-0 top-0 z-30 h-0.5 overflow-hidden">
          <div className="h-full w-1/3 animate-[database-progress_1.1s_ease-in-out_infinite] bg-primary" />
        </div>
      ) : null}
      {run.results.length > 1 ? <ResultTabs run={run} onShow={(activeResult) => changeRun(tabId, { activeResult })} /> : null}
      <Notices notices={run.notices} />
      {run.failure ? <Message title={run.failure} tone="error" /> : null}
      {result ? <ResultBody key={`${run.startedAt}:${run.activeResult}`} result={result} type={type} /> : null}
      {!result && !run.failure && run.running ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-muted-foreground text-xs">
          <Spinner className="size-3.5" /> Running…
        </div>
      ) : null}
    </div>
  );
}
