/** What a row of the explorer's tree says. */
import { CodeXmlIcon, ColumnsIcon, EyeIcon, FolderIcon, KeyRoundIcon, LinkIcon, type LucideIcon, TableIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { ExplorerRow } from "~/database/explorerRows";
import { cn } from "~/lib/utils";
import { DATABASE_LABEL } from "~/loop/databases";

import { Spinner } from "../ui/spinner";

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

type ConnectionRow = Extract<ExplorerRow, { kind: "connection" }>;
type ColumnRow = Extract<ExplorerRow, { kind: "column" }>;

function ConnectionDot({ state }: { state: ConnectionRow["state"] }) {
  if (state?.loading) return <Spinner className="size-3 shrink-0" />;
  const colour = state?.error ? "bg-destructive" : state?.schema ? "bg-success" : "bg-muted-foreground/35";
  return <span className={cn("mx-0.5 size-2 shrink-0 rounded-full", colour)} />;
}

function columnIcon({ column, table }: ColumnRow): { icon: LucideIcon; tone: string } {
  if (table.primaryKey.includes(column.name)) return { icon: KeyRoundIcon, tone: "text-warning" };
  if (table.foreignKeys.some(({ columns }) => columns.includes(column.name))) return { icon: LinkIcon, tone: "text-muted-foreground" };
  return { icon: ColumnsIcon, tone: "text-muted-foreground/50" };
}

function RowBody({ icon, name, detail, strong = false }: { icon: ReactNode; name: string; detail: string; strong?: boolean }) {
  return (
    <>
      {icon}
      <span className={cn("min-w-0 truncate", strong && "font-medium")}>{name}</span>
      <span className="ml-auto min-w-0 shrink-[3] truncate pl-2 text-[11px] text-muted-foreground/65 tabular-nums">{detail}</span>
    </>
  );
}

function contentOf(row: ExplorerRow): ReactNode {
  switch (row.kind) {
    case "connection":
      return <RowBody strong detail={DATABASE_LABEL[row.connection.type]} icon={<ConnectionDot state={row.state} />} name={row.connection.title} />;
    case "schema":
      return <RowBody detail={String(row.tables)} icon={<FolderIcon className="size-3.5 shrink-0 text-muted-foreground/80" />} name={row.name} />;
    case "table": {
      const Icon = row.table.kind.endsWith("view") ? EyeIcon : TableIcon;
      const detail = row.table.rows === null ? "" : compact.format(row.table.rows);
      return <RowBody detail={detail} icon={<Icon className="size-3.5 shrink-0 text-chip-blue-foreground" />} name={row.table.name} />;
    }
    case "column": {
      const { icon: Icon, tone } = columnIcon(row);
      return <RowBody detail={row.column.type} icon={<Icon className={cn("size-3 shrink-0", tone)} />} name={row.column.name} />;
    }
    case "note":
      return (
        <span className={cn("truncate", row.tone === "error" ? "text-destructive" : "text-muted-foreground/70")} title={row.text}>
          {row.text}
        </span>
      );
  }
}

export function ExplorerRowContent({ row, onQuery }: { row: ExplorerRow; onQuery: () => void }) {
  return (
    <>
      {contentOf(row)}
      {row.kind === "connection" ? (
        <button
          aria-label={`New query on ${row.connection.title}`}
          className="hidden size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground group-hover/row:flex"
          tabIndex={-1}
          title="New query"
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onQuery();
          }}
        >
          <CodeXmlIcon className="size-3.5" />
        </button>
      ) : null}
    </>
  );
}
