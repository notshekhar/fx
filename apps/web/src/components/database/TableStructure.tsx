/** A table's columns, keys and indexes. */
import { ArrowRightIcon } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

import { browseSession, databaseApi, type DatabaseSchema, type ForeignKey, type SchemaTable, type TableIndex } from "~/database/api";
import { errorText } from "~/lib/errorText";
import type { TableRef } from "~/database/workspaceStore";

import { ColumnKeyIcon } from "./GridHeader";

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h4 className="flex items-baseline gap-1.5 px-1 font-medium text-foreground/90 text-xs">
        {title}
        <span className="font-normal text-muted-foreground/70 tabular-nums">{count}</span>
      </h4>
      <div className="overflow-hidden rounded-lg border border-border/60 bg-card">{children}</div>
    </section>
  );
}

const ROW = "flex items-center gap-3 border-border/50 border-b px-3 py-1.5 font-mono text-[12px] last:border-b-0";

function Columns({ table }: { table: SchemaTable }) {
  const foreign = new Set(table.foreignKeys.flatMap(({ columns }) => columns));
  return table.columns.map((column) => {
    const key = table.primaryKey.includes(column.name) ? "primary" : foreign.has(column.name) ? "foreign" : undefined;
    return (
      <div key={column.name} className={ROW}>
        <span className="flex w-2/5 min-w-0 items-center gap-1.5">
          <span className="flex w-3 shrink-0 justify-center">
            <ColumnKeyIcon column={{ key }} />
          </span>
          <span className="select-text truncate" title={column.name}>
            {column.name}
          </span>
        </span>
        <span className="w-1/4 min-w-0 truncate text-chip-blue-foreground" title={column.type}>
          {column.type}
        </span>
        <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground" title={column.default ?? undefined}>
          {[column.nullable ? "" : "not null", column.default === null ? "" : `default ${column.default}`].filter(Boolean).join(" · ")}
        </span>
      </div>
    );
  });
}

interface KeyRow {
  readonly from: string;
  readonly to: string;
  /** The table at the other end. */
  readonly other: { readonly schema: string; readonly table: string };
}

function KeyRows({ rows, onOpen }: { rows: readonly KeyRow[]; onOpen: (other: KeyRow["other"]) => void }) {
  return rows.map(({ from, to, other }) => (
    <button key={`${from}${to}`} className={`${ROW} w-full text-left hover:bg-accent/50`} type="button" onClick={() => onOpen(other)}>
      <span className="min-w-0 truncate">{from}</span>
      <ArrowRightIcon className="size-3 shrink-0 text-muted-foreground" />
      <span className="min-w-0 truncate">{to}</span>
    </button>
  ));
}

const end = (table: string, columns: readonly string[]) => `${table} (${columns.join(", ")})`;

const outgoing = ({ foreignKeys }: SchemaTable): KeyRow[] =>
  foreignKeys.map((key) => ({ from: key.columns.join(", "), to: end(key.table, key.targetColumns), other: key }));

function incoming(schema: DatabaseSchema, table: SchemaTable): KeyRow[] {
  const points = (key: ForeignKey) => key.schema === table.schema && key.table === table.name;
  return schema.tables.flatMap((other) =>
    other.foreignKeys.filter(points).map((key) => ({
      from: end(other.name, key.columns),
      to: key.targetColumns.join(", "),
      other: { schema: other.schema, table: other.name },
    })),
  );
}

function useIndexes(connectionId: string, { schema, name }: SchemaTable) {
  const [state, setState] = useState<{ indexes: readonly TableIndex[]; error: string | null }>({ indexes: [], error: null });
  useEffect(() => {
    let current = true;
    databaseApi
      .indexes(browseSession(connectionId), schema, name)
      .then((indexes) => current && setState({ indexes, error: null }))
      .catch((cause) => current && setState({ indexes: [], error: errorText(cause) }));
    return () => {
      current = false;
    };
  }, [connectionId, schema, name]);
  return state;
}

export function TableStructure({
  connectionId,
  schema,
  table,
  onOpenTable,
}: {
  connectionId: string;
  schema: DatabaseSchema;
  table: SchemaTable;
  onOpenTable: (table: TableRef) => void;
}) {
  const { indexes, error } = useIndexes(connectionId, table);
  const open = ({ schema, table }: KeyRow["other"]) => onOpenTable({ connectionId, schema, table });
  const [keys, references] = [outgoing(table), incoming(schema, table)];
  return (
    <div className="min-h-0 flex-1 space-y-5 overflow-auto p-3">
      <Section count={table.columns.length} title="Columns">
        <Columns table={table} />
      </Section>
      {keys.length > 0 ? (
        <Section count={keys.length} title="Points to">
          <KeyRows rows={keys} onOpen={open} />
        </Section>
      ) : null}
      {references.length > 0 ? (
        <Section count={references.length} title="Pointed at by">
          <KeyRows rows={references} onOpen={open} />
        </Section>
      ) : null}
      {error ? <p className="px-1 text-destructive text-xs">Couldn't read the indexes: {error}</p> : null}
      {indexes.length > 0 ? (
        <Section count={indexes.length} title="Indexes">
          {indexes.map((index) => (
            <div key={index.name} className={`${ROW} flex-wrap gap-y-0.5`}>
              <span className="select-text break-all">{index.name}</span>
              {index.unique ? <span className="rounded bg-chip-blue px-1.5 text-[10.5px] text-chip-blue-foreground">unique</span> : null}
              <span className="w-full select-text break-words text-[11px] text-muted-foreground">{index.definition}</span>
            </div>
          ))}
        </Section>
      ) : null}
    </div>
  );
}
