/** Rows as text to paste or save elsewhere. */
import type { DatabaseType } from "~/loop/databases";

import type { Cell } from "./api";
import { sqlLiteral, sqlName } from "./sqlNames";

export interface CopiedRows {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly (Cell | undefined)[])[];
}

export type CopyFormat = "tsv" | "csv" | "json" | "markdown" | "insert";

export const COPY_FORMATS: readonly { readonly format: CopyFormat; readonly label: string }[] = [
  { format: "csv", label: "CSV" },
  { format: "json", label: "JSON" },
  { format: "markdown", label: "Markdown" },
  { format: "insert", label: "SQL inserts" },
];

const csvField = (value: string) => (/[",\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
const markdownField = (value: string) => value.replaceAll("|", "\\|").replace(/\s*\n\s*/g, " ");

/** Pasting into a sheet: a tab or a line break inside a cell would start another one. */
const tsvField = (value: string) => (/[\t\n\r"]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);

function jsonRows({ columns, rows }: CopiedRows): string {
  return JSON.stringify(
    rows.map((row) => Object.fromEntries(columns.map((column, index) => [column, row[index] ?? null]))),
    null,
    2,
  );
}

function markdownRows({ columns, rows }: CopiedRows): string {
  const line = (cells: readonly string[]) => `| ${cells.map(markdownField).join(" | ")} |`;
  return [line(columns), line(columns.map(() => "---")), ...rows.map((row) => line(row.map((cell) => cell ?? "NULL")))].join("\n");
}

function insertRows({ columns, rows }: CopiedRows, type: DatabaseType, table: string): string {
  const names = columns.map((column) => sqlName(type, column)).join(", ");
  const values = rows.map((row) => `  (${row.map((cell) => (cell == null ? "NULL" : sqlLiteral(type, cell))).join(", ")})`);
  return `INSERT INTO ${table} (${names}) VALUES\n${values.join(",\n")};`;
}

export function rowsAsText(copied: CopiedRows, format: CopyFormat, target: { type: DatabaseType; table: string }): string {
  const lines = (field: (value: string) => string, separator: string, withHeader: boolean) =>
    [...(withHeader ? [copied.columns] : []), ...copied.rows].map((row) => row.map((cell) => field(cell ?? "")).join(separator)).join("\n");
  switch (format) {
    case "tsv":
      return lines(tsvField, "\t", false);
    case "csv":
      return lines(csvField, ",", true);
    case "json":
      return jsonRows(copied);
    case "markdown":
      return markdownRows(copied);
    case "insert":
      return insertRows(copied, target.type, target.table);
  }
}
