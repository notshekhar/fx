/** Copying and saving what a grid shows. */
import { type CopiedRows, type CopyFormat, rowsAsText } from "~/database/copyRows";
import { type GridSelection, selectionBounds } from "~/database/gridSelection";
import type { ShownRow } from "~/database/tableEdits";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import type { DatabaseType } from "~/loop/databases";

import { stackedThreadToast, toastManager } from "../ui/toast";

/** Where the rows are from, for the inserts and the file's name. */
export interface CopySource {
  readonly type: DatabaseType;
  readonly table: string;
}

export function allOf(columns: readonly { name: string }[], rows: readonly ShownRow[]): CopiedRows {
  return { columns: columns.map(({ name }) => name), rows: rows.map(({ cells }) => cells) };
}

export function selectedOf(all: CopiedRows, selection: GridSelection): CopiedRows {
  const { top, bottom, left, right } = selectionBounds(selection);
  return { columns: all.columns.slice(left, right + 1), rows: all.rows.slice(top, bottom + 1).map((row) => row.slice(left, right + 1)) };
}

export async function copyRows(rows: CopiedRows, format: CopyFormat, source: CopySource): Promise<void> {
  try {
    await writeTextToClipboard(rowsAsText(rows, format, source));
  } catch (cause) {
    toastManager.add(stackedThreadToast({ type: "error", title: "Couldn't copy", description: String(cause) }));
  }
}

const FILE_ENDINGS: Readonly<Record<CopyFormat, string>> = { tsv: "tsv", csv: "csv", json: "json", markdown: "md", insert: "sql" };

export function saveRows(rows: CopiedRows, format: CopyFormat, source: CopySource): void {
  const url = URL.createObjectURL(new Blob([rowsAsText(rows, format, source)], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${source.table.replace(/[^\w.-]+/g, "_") || "rows"}.${FILE_ENDINGS[format]}`;
  link.click();
  URL.revokeObjectURL(url);
}

