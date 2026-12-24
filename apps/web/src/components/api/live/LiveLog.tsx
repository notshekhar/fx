/** What goes over a connection that stays open (a socket, or an event stream): a list to filter, and one message at a time in full. */
import { ArrowDownLeftIcon, ArrowUpRightIcon, BrushCleaningIcon, CopyIcon, XIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { sizeText } from "~/api/format";
import { type LiveFrame, matching } from "~/api/live";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { cn } from "~/lib/utils";

import { Centered } from "../../workbench/Centered";
import { IconButton } from "../../workbench/IconButton";
import { SearchBox } from "../../workbench/SearchBox";
import { SplitPane } from "../../workbench/SplitPane";
import { CodeText } from "../editor/CodeText";
import { attempt } from "../panelContext";
import { LIVE_ROW, LiveList } from "./LiveList";

/** A row shows the start of its message; the rest would only slow the list down. */
const ROW_CHARS = 400;

const afterText = (offsetMs: number) => `+${(offsetMs / 1000).toFixed(2)}s`;

function Direction({ frame }: { frame: LiveFrame }) {
  const sent = frame.direction === "sent";
  const Icon = sent ? ArrowUpRightIcon : ArrowDownLeftIcon;
  return <Icon aria-label={sent ? "Sent" : "Received"} className={cn("size-3.5 shrink-0", sent ? "text-chip-orange-foreground" : "text-chip-green-foreground")} />;
}

function FrameRow({ frame, picked, onPick }: { frame: LiveFrame; picked: boolean; onPick: () => void }) {
  const { direction, text, offsetMs, event, size } = frame;
  if (direction === "system") return <li className={cn("select-text border-border/50 border-b px-3 py-1.5 text-center text-[11px] text-muted-foreground", LIVE_ROW)}>{text}</li>;
  return (
    <li className={LIVE_ROW}>
      <button
        aria-pressed={picked}
        className={cn("flex w-full cursor-pointer items-center gap-2 border-border/50 border-b px-3 py-1.5 text-left font-mono text-xs hover:bg-accent/40", picked && "bg-accent")}
        type="button"
        onClick={onPick}
      >
        <Direction frame={frame} />
        {event ? <span className="max-w-[35%] shrink-0 truncate text-chip-violet-foreground">{event}</span> : null}
        <span className="min-w-0 flex-1 truncate">{text.slice(0, ROW_CHARS)}</span>
        <span className="shrink-0 text-[11px] text-muted-foreground/70 tabular-nums">
          {sizeText(size)} · {afterText(offsetMs)}
        </span>
      </button>
    </li>
  );
}

function FrameDetail({ frame, onClose }: { frame: LiveFrame; onClose: () => void }) {
  const { direction, text, offsetMs, event, size, binary, id } = frame;
  const facts = [event, id ? `id ${id}` : null, binary ? "bytes" : null, sizeText(size), afterText(offsetMs)].filter(Boolean);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-8 shrink-0 items-center gap-2 border-border/60 border-b pr-1.5 pl-3 text-xs">
        <Direction frame={frame} />
        <span>{direction === "sent" ? "Sent" : "Received"}</span>
        <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground tabular-nums">{facts.join(" · ")}</span>
        <IconButton label="Copy the message" onClick={() => void attempt("copy it", () => writeTextToClipboard(text))}>
          <CopyIcon />
        </IconButton>
        <IconButton label="Close" onClick={onClose}>
          <XIcon />
        </IconButton>
      </div>
      {text === "" ? <Centered>The message is empty.</Centered> : <CodeText fill pretty label="Message" text={text} />}
    </div>
  );
}

export interface LiveStatus {
  readonly label: string;
  /** The class that colours its dot. */
  readonly dot: string;
}

export function LiveLog({ frames, status, waiting, onClear }: { frames: readonly LiveFrame[]; status: LiveStatus; /** What it says while there is nothing. */ waiting: string; onClear: () => void }) {
  const [search, setSearch] = useState("");
  const [pickedIndex, setPicked] = useState<number | null>(null);
  const shown = useMemo(() => matching(frames, search), [frames, search]);
  const picked = frames.find(({ index }) => index === pickedIndex);
  const sent = frames.filter(({ direction }) => direction === "sent").length;
  const received = frames.filter(({ direction }) => direction === "received").length;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-border/60 border-b pr-1.5 pl-3 text-xs">
        <span className={cn("size-2 shrink-0 rounded-full", status.dot)} />
        <span className="shrink-0">{status.label}</span>
        <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground tabular-nums">{[sent ? `${sent} sent` : "", received ? `${received} received` : ""].filter(Boolean).join(" · ")}</span>
        <SearchBox className="w-36 shrink" label="Filter" value={search} onChange={setSearch} />
        <IconButton disabled={frames.length === 0} label="Clear" onClick={onClear}>
          <BrushCleaningIcon />
        </IconButton>
      </div>
      {shown.length === 0 ? (
        <Centered>{search ? `Nothing has “${search}” in it.` : waiting}</Centered>
      ) : (
        <SplitPane
          bottom={picked ? <FrameDetail key={picked.index} frame={picked} onClose={() => setPicked(null)} /> : null}
          top={
            <LiveList length={shown.length}>
              <ul>
                {shown.map((frame) => (
                  <FrameRow key={frame.index} frame={frame} picked={frame === picked} onPick={() => setPicked(frame === picked ? null : frame.index)} />
                ))}
              </ul>
            </LiveList>
          }
          topShare={0.5}
        />
      )}
    </div>
  );
}
