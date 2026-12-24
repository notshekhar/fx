/** What a row of the collections tree says. */
import { FolderIcon, LibraryIcon, PlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import { methodLabel, methodTone } from "~/api/format";
import type { ExplorerRow } from "~/api/tree";
import { cn } from "~/lib/utils";

export function MethodTag({ type, method, className }: { type: string; method: string; className?: string }) {
  return <span className={cn("shrink-0 font-mono font-semibold text-[10px] leading-none", methodTone(method), className)}>{methodLabel(type, method)}</span>;
}

function CollectionName({ row }: { row: Extract<ExplorerRow, { kind: "collection" }> }) {
  const { name, environment, mock } = row.collection;
  return (
    <>
      <LibraryIcon className="size-3.5 shrink-0 text-chip-violet-foreground" />
      <span className="min-w-0 truncate font-medium">{name}</span>
      {mock.running ? <span aria-label="Mock server running" className="size-1.5 shrink-0 rounded-full bg-success" title={`Mock server on ${mock.url}`} /> : null}
      <span className="ml-auto min-w-0 shrink-[3] truncate pl-2 text-[11px] text-muted-foreground/65 group-hover/row:hidden">{environment}</span>
    </>
  );
}

function contentOf(row: ExplorerRow): ReactNode {
  switch (row.kind) {
    case "collection":
      return <CollectionName row={row} />;
    case "folder":
      return (
        <>
          <FolderIcon className="size-3.5 shrink-0 text-muted-foreground/80" />
          <span className="min-w-0 truncate">{row.folder.name}</span>
        </>
      );
    case "request":
      return (
        <>
          <MethodTag className="w-8" method={row.request.method} type={row.request.socketIO ? "socketio" : row.request.type} />
          <span className="min-w-0 truncate" title={row.request.url}>
            {row.request.name}
          </span>
          {row.place ? <span className="ml-auto min-w-0 shrink-[3] truncate pl-2 text-[11px] text-muted-foreground/65">{row.place}</span> : null}
        </>
      );
    case "note":
      return (
        <span className={cn("truncate", row.tone === "error" ? "text-destructive" : "text-muted-foreground/70")} title={row.text}>
          {row.text}
        </span>
      );
  }
}

export function ExplorerRowContent({ row, onCreate }: { row: ExplorerRow; onCreate: () => void }) {
  return (
    <>
      {contentOf(row)}
      {row.kind === "collection" || row.kind === "folder" ? (
        <button
          aria-label="New request here"
          className="ml-auto hidden size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground group-hover/row:flex"
          tabIndex={-1}
          title="New request"
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onCreate();
          }}
        >
          <PlusIcon className="size-3.5" />
        </button>
      ) : null}
    </>
  );
}
