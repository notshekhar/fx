/** Under a table's rows: which of them are shown, and the pages. */
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { countEdits } from "~/database/tableEdits";
import { PAGE_ROWS } from "~/database/tableQuery";
import { countRows, type TableSource, type TableTabState } from "~/database/tableTabs";

import { reportSettingsError } from "../settings/settingsErrors";
import { Spinner } from "../ui/spinner";
import { IconButton } from "../workbench/IconButton";
import { duration, plural } from "./resultText";

/** Why paging, sorting and filtering wait: they would bring other rows under the changes. */
export const SAVE_FIRST = "Save or discard your changes first";

function rowRange({ view, total, page }: TableTabState): string {
  if (!page) return "";
  const from = view.page * PAGE_ROWS;
  const rows = page.rows.length;
  if (rows === 0) return from === 0 ? "No rows" : "No more rows";
  if (from === 0 && !page.hasNext) return plural(rows, "row");
  return `${(from + 1).toLocaleString()}–${(from + rows).toLocaleString()}${total === null ? "" : ` of ${total.toLocaleString()}`}`;
}

/** Counting reads the whole table, so it waits to be asked. */
function CountButton({ source }: { source: TableSource }) {
  const [counting, setCounting] = useState(false);
  const count = async () => {
    setCounting(true);
    await countRows(source).catch((cause) => reportSettingsError("Couldn't count the rows", cause));
    setCounting(false);
  };
  return (
    <button
      className="shrink-0 rounded px-1 text-muted-foreground/80 underline-offset-2 hover:text-foreground hover:underline"
      disabled={counting}
      type="button"
      onClick={() => void count()}
    >
      {counting ? "Counting…" : "Count all"}
    </button>
  );
}

export function TableFooter({ source, state, tools, onPage }: { source: TableSource; state: TableTabState; tools: ReactNode; onPage: (page: number) => void }) {
  const { view, page, total, edits, loading } = state;
  const dirty = countEdits(edits) > 0;
  const hint = dirty ? { hint: SAVE_FIRST } : {};
  const isPaged = page !== null && (page.hasNext || view.page > 0);
  return (
    <div className="flex h-8 shrink-0 items-center gap-1 border-border/60 border-t px-1.5 text-[11.5px] text-muted-foreground tabular-nums">
      {isPaged ? (
        <IconButton disabled={dirty || view.page === 0} label="Previous page" {...hint} onClick={() => onPage(view.page - 1)}>
          <ChevronLeftIcon />
        </IconButton>
      ) : null}
      <span className={isPaged ? "shrink-0" : "shrink-0 pl-1.5"}>{rowRange(state)}</span>
      {isPaged ? (
        <IconButton disabled={dirty || !page.hasNext} label="Next page" {...hint} onClick={() => onPage(view.page + 1)}>
          <ChevronRightIcon />
        </IconButton>
      ) : null}
      {isPaged && total === null ? <CountButton source={source} /> : null}
      {loading ? <Spinner className="size-3" /> : null}
      {page && !loading ? <span className="truncate text-muted-foreground/60">{duration(page.durationMs)}</span> : null}
      <span className="flex-1" />
      {tools}
    </div>
  );
}
