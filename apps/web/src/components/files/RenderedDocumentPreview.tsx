/**
 * The rendered side of the Files panel's rendered/source toggle for HTML and
 * CSV/TSV (markdown keeps its own surface, which supports comments).
 */
import { useMemo } from "react";

import { delimiterForPath, MAX_TABLE_ROWS, parseDelimited } from "./delimitedText";

/** HTML in an empty sandbox: it lays out, but runs no scripts and reaches nothing. */
export function HtmlPreview({ contents, title }: { readonly contents: string; readonly title: string }) {
  return <iframe className="min-h-0 w-full flex-1 border-0 bg-white" sandbox="" srcDoc={contents} title={title} />;
}

/** CSV/TSV as a table: the first row is the header and sticks while scrolling. */
export function DelimitedTablePreview({ contents, path }: { readonly contents: string; readonly path: string }) {
  const table = useMemo(() => parseDelimited(contents, delimiterForPath(path)), [contents, path]);
  const [header = [], ...rows] = table.rows;
  const columns = Math.max(header.length, ...rows.map((row) => row.length));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {table.truncated ? (
        <div className="shrink-0 border-amber-500/20 border-b bg-amber-500/8 px-3 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
          Showing the first {MAX_TABLE_ROWS.toLocaleString()} rows.
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-max min-w-full border-separate border-spacing-0 font-mono text-xs">
          <thead className="sticky top-0 z-10 bg-background">
            <tr>
              <th className="border-border/60 border-b px-2 py-1 text-right font-normal text-muted-foreground/80">#</th>
              {Array.from({ length: columns }, (_, column) => (
                <th key={column} className="border-border/60 border-b border-l px-2 py-1 text-left font-medium">
                  {header[column] ?? ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index} className="hover:bg-accent/40">
                <td className="border-border/40 border-b px-2 py-0.5 text-right text-muted-foreground/80 tabular-nums">
                  {index + 1}
                </td>
                {Array.from({ length: columns }, (_, column) => (
                  <td key={column} className="max-w-96 truncate border-border/40 border-b border-l px-2 py-0.5" title={row[column]}>
                    {row[column] ?? ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
