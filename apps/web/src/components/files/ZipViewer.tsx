/**
 * A ZIP's entries as a list — path, size, packed size — and a read-only
 * view of a text entry when one is clicked. Binary entries say so.
 */
import { ArrowLeft, FileIcon, FolderIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { cn } from "~/lib/utils";

import { formatBytes, PreviewMessage, PreviewSpinner } from "./previewStates";
import { listZipEntries, readZipEntry, type ZipEntry } from "./zipArchive";

/** Bigger entries are not opened inline; the list still shows them. */
const MAX_INLINE_ENTRY_BYTES = 2 * 1024 * 1024;

export function ZipViewer({ bytes, name }: { readonly bytes: Uint8Array; readonly name: string }) {
  const listing = useMemo(() => {
    try {
      return listZipEntries(bytes).sort((a, b) => a.path.localeCompare(b.path));
    } catch (error) {
      return error instanceof Error ? error : new Error(String(error));
    }
  }, [bytes]);
  const [open, setOpen] = useState<ZipEntry | null>(null);

  if (listing instanceof Error) return <PreviewMessage tone="error">{listing.message}</PreviewMessage>;
  if (open) return <ZipEntryView bytes={bytes} entry={open} onBack={() => setOpen(null)} />;
  const files = listing.filter((entry) => !entry.directory);
  const total = files.reduce((sum, entry) => sum + entry.size, 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-border/60 border-b px-3 py-1.5 text-[11px] text-muted-foreground">
        {name} · {files.length.toLocaleString()} files · {formatBytes(total)} unpacked
      </div>
      <div className="min-h-0 flex-1 overflow-auto py-1">
        {listing.map((entry) => (
          <button
            key={entry.path}
            type="button"
            disabled={entry.directory}
            onClick={() => setOpen(entry)}
            className={cn(
              "flex w-full items-center gap-2 px-3 py-1 text-left font-mono text-xs",
              entry.directory ? "text-muted-foreground" : "hover:bg-accent/60",
            )}
            style={{ paddingLeft: `${12 + depth(entry.path) * 14}px` }}
          >
            {entry.directory ? (
              <FolderIcon className="size-3.5 shrink-0" />
            ) : (
              <FileIcon className="size-3.5 shrink-0 text-muted-foreground" />
            )}
            <span className="min-w-0 flex-1 truncate">{baseName(entry.path)}</span>
            {entry.directory ? null : (
              <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{formatBytes(entry.size)}</span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

function ZipEntryView({ bytes, entry, onBack }: { readonly bytes: Uint8Array; readonly entry: ZipEntry; readonly onBack: () => void }) {
  const contents = useEntryText(bytes, entry);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-border/60 border-b px-2 py-1">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" /> All files
        </button>
        <span className="min-w-0 truncate font-mono text-[11px]">{entry.path}</span>
      </div>
      {contents === null ? (
        <PreviewSpinner />
      ) : contents.kind === "message" ? (
        <PreviewMessage tone="muted">{contents.text}</PreviewMessage>
      ) : (
        <pre className="min-h-0 flex-1 overflow-auto p-3 font-mono text-xs leading-relaxed">{contents.text}</pre>
      )}
    </div>
  );
}

type EntryText = { kind: "text"; text: string } | { kind: "message"; text: string };

function useEntryText(bytes: Uint8Array, entry: ZipEntry): EntryText | null {
  const [contents, setContents] = useState<EntryText | null>(null);
  useEffect(() => {
    if (entry.size > MAX_INLINE_ENTRY_BYTES) {
      setContents({ kind: "message", text: `${formatBytes(entry.size)} is too big to show here.` });
      return;
    }
    let live = true;
    setContents(null);
    readZipEntry(bytes, entry)
      .then((data) => {
        if (!live) return;
        const binary = data.subarray(0, 8000).includes(0);
        setContents(
          binary ? { kind: "message", text: "Binary file." } : { kind: "text", text: new TextDecoder().decode(data) },
        );
      })
      .catch((error: unknown) => live && setContents({ kind: "message", text: String(error instanceof Error ? error.message : error) }));
    return () => {
      live = false;
    };
  }, [bytes, entry]);
  return contents;
}

const depth = (path: string) => path.replace(/\/$/, "").split("/").length - 1;
const baseName = (path: string) => path.replace(/\/$/, "").split("/").pop() ?? path;
