/**
 * oren's database tools in the transcript: connections as chips, and a query
 * as one line that opens to its SQL and the rows it brought back.
 */
import { ArrowUpRightIcon, ChevronDownIcon, ChevronRightIcon, DatabaseIcon } from "lucide-react";
import { use, useState } from "react";

import { openDatabaseQuery } from "../../database/openDatabaseQuery";
import { DATABASE_LABEL, type DatabaseType } from "../../loop/databases";
import { CellText } from "../database/CellText";
import { ArtifactThreadContext } from "./ArtifactCard";
import { isRecord, parsedToolOutput } from "./orenToolOutput";
import { ChipDetail, ChipList, LISTED_CHIPS, OREN_CHIP_CLASS, PendingOrFailed, stringArg } from "./orenToolParts";
import type { LoopToolEntry } from "./loopEntry";

export const DATABASE_LIST_TOOL = "oren__list_db_connections";
export const DATABASE_CREATE_TOOL = "oren__create_connection";
export const SQL_TOOL = "oren__sql";

const VERBS: Readonly<Record<string, { running: string; failed: string }>> = {
  [DATABASE_LIST_TOOL]: { running: "Listing databases", failed: "Couldn't list the databases" },
  [DATABASE_CREATE_TOOL]: { running: "Connecting to the database", failed: "Couldn't connect to the database" },
  [SQL_TOOL]: { running: "Querying the database", failed: "The query failed" },
};

/** Rows the opened query draws; the agent may have read more. */
const SHOWN_ROWS = 50;

export function isDatabaseTool(toolName: string): boolean {
  return toolName in VERBS;
}

export interface ListedConnection {
  readonly id: string;
  readonly title: string;
  readonly type: string;
}

/** The connections a list or a create answered with. */
export function connectionsOf(output: string | undefined): ListedConnection[] {
  const value = parsedToolOutput(output);
  return (Array.isArray(value) ? value : [value]).flatMap((row) =>
    isRecord(row) && typeof row.connection_id === "string" && typeof row.title === "string"
      ? [{ id: row.connection_id, title: row.title, type: String(row.type) }]
      : [],
  );
}

export interface QueryResult {
  readonly connection: string;
  readonly columns: readonly string[];
  readonly rows: readonly (readonly unknown[])[];
  /** There were more rows than the agent got. */
  readonly cut: boolean;
}

export interface WriteResult {
  readonly connection: string;
  /** Null for a write that changes no rows, like making a table. */
  readonly affected: number | null;
}

export function writeResultOf(output: string | undefined): WriteResult | null {
  const value = parsedToolOutput(output);
  if (!isRecord(value) || typeof value.done !== "string") return null;
  return { connection: String(value.connection), affected: typeof value.rows_affected === "number" ? value.rows_affected : null };
}

export function queryResultOf(output: string | undefined): QueryResult | null {
  const value = parsedToolOutput(output);
  if (!isRecord(value) || !Array.isArray(value.columns) || !Array.isArray(value.rows)) return null;
  return {
    connection: String(value.connection),
    columns: value.columns.map(String),
    rows: value.rows.filter((row): row is unknown[] => Array.isArray(row)),
    cut: typeof value.note === "string",
  };
}

function rowCount({ rows, cut }: QueryResult): string {
  return `${rows.length}${cut ? "+" : ""} ${rows.length === 1 && !cut ? "row" : "rows"}`;
}

function writeCount({ affected }: WriteResult): string {
  return affected === null ? "Done" : `${affected} ${affected === 1 ? "row" : "rows"} changed`;
}

function ConnectionChip({ connection }: { readonly connection: ListedConnection }) {
  return (
    <span className={OREN_CHIP_CLASS} title={connection.title}>
      <DatabaseIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 truncate font-medium text-foreground/85">{connection.title}</span>
      <ChipDetail>{DATABASE_LABEL[connection.type as DatabaseType] ?? connection.type}</ChipDetail>
    </span>
  );
}

/** A cell as the database would write it; numbers and booleans came as JSON's own. */
function cellText(cell: unknown): string | null {
  if (cell === null || cell === undefined) return null;
  return typeof cell === "string" ? cell : JSON.stringify(cell);
}

function ResultTable({ result }: { readonly result: QueryResult }) {
  const hidden = result.rows.length - SHOWN_ROWS;
  return (
    <div className="max-h-80 overflow-auto">
      <table className="border-separate border-spacing-0 text-left font-mono text-[11.5px] leading-[1.55]">
        <thead>
          <tr>
            {result.columns.map((column, index) => (
              // Two columns of a join can share a name; the position is the column.
              <th
                className="sticky top-0 border-border/50 border-b bg-card px-2.5 py-1 font-medium whitespace-nowrap text-muted-foreground"
                key={index}
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.rows.slice(0, SHOWN_ROWS).map((row, rowIndex) => (
            <tr className="hover:bg-accent/25" key={rowIndex}>
              {row.map((cell, index) => (
                <td
                  className="max-w-80 truncate border-border/30 border-b px-2.5 py-1 text-foreground/85"
                  key={index}
                  title={cellText(cell) ?? "NULL"}
                >
                  <CellText type="" value={cellText(cell)} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {hidden > 0 ? <p className="px-2.5 py-1 text-[11.5px] text-muted-foreground/80">+{hidden} more rows</p> : null}
    </div>
  );
}

function OpenInPanel({ connectionId, query }: { readonly connectionId: string; readonly query: string }) {
  const threadRef = use(ArtifactThreadContext);
  if (!threadRef || !connectionId) return null;
  return (
    <button
      className="flex w-full items-center gap-1.5 border-border/50 border-t px-2.5 py-1.5 text-left text-[12px] text-muted-foreground hover:bg-accent/40 hover:text-foreground"
      type="button"
      onClick={() => openDatabaseQuery(threadRef, connectionId, query)}
    >
      <ArrowUpRightIcon aria-hidden className="size-3.5" />
      Open in the Database panel
    </button>
  );
}

function QueryRow({ connectionId, query, result }: { readonly connectionId: string; readonly query: string; readonly result: QueryResult | WriteResult }) {
  const rows = "rows" in result ? result : null;
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
  return (
    <div className="py-px">
      <button
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-left transition-colors hover:bg-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70"
        type="button"
        onClick={() => setOpen((value) => !value)}
      >
        <DatabaseIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground/80" />
        <span className="max-w-[40%] shrink-0 truncate font-medium text-[13px] text-foreground/85">{rows ? "Queried" : "Changed"} {result.connection}</span>
        <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-trace-foreground">{query.replace(/\s+/g, " ")}</span>
        <span className="flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground/80">
          <span className="tabular-nums">{"rows" in result ? rowCount(result) : writeCount(result)}</span>
          <Chevron aria-hidden className="size-3.5" />
        </span>
      </button>
      {open ? (
        <div className="mt-1 ml-[22px] overflow-hidden rounded-md border border-border/50 bg-muted/25">
          <pre className="max-h-60 overflow-auto border-border/50 border-b px-2.5 py-1.5 font-mono text-[11.5px] leading-[1.55] whitespace-pre-wrap break-words text-foreground/85">
            {query}
          </pre>
          {rows && rows.rows.length > 0 ? <ResultTable result={rows} /> : null}
          {rows?.rows.length === 0 ? <p className="px-2.5 py-1.5 text-[12px] text-muted-foreground/80">No rows</p> : null}
          <OpenInPanel connectionId={connectionId} query={query} />
        </div>
      ) : null}
    </div>
  );
}

export function DatabaseToolRow({ tool }: { readonly tool: LoopToolEntry }) {
  const query = stringArg(tool.args, "query");
  if (tool.isPartial || tool.isError) {
    return (
      <PendingOrFailed
        error={tool.output}
        failed={tool.isError && !tool.isPartial}
        // Never the other arguments of a new connection: one is its password.
        subject={tool.name === SQL_TOOL ? query : stringArg(tool.args, "title")}
        verbs={VERBS[tool.name]!}
      />
    );
  }
  if (tool.name === SQL_TOOL) {
    const result = queryResultOf(tool.output) ?? writeResultOf(tool.output);
    return result ? <QueryRow connectionId={stringArg(tool.args, "connection_id")} query={query} result={result} /> : null;
  }
  const connections = connectionsOf(tool.output);
  return (
    <ChipList empty="No databases yet" total={connections.length}>
      {connections.slice(0, LISTED_CHIPS).map((connection) => (
        <ConnectionChip connection={connection} key={connection.id} />
      ))}
    </ChipList>
  );
}
