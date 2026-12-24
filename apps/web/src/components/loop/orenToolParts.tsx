/**
 * The parts every oren tool row is drawn with, so a subthread, an artifact and a
 * setting read as one family: a rounded chip, a quoted message under it, and a
 * wrapped list of chips that says how many more there were.
 */
import type { ReactNode } from "react";

/** One chip's frame. A chip is a link or a button; this is its look. */
export const OREN_CHIP_CLASS =
  "group/fxchip inline-flex h-7 min-w-0 max-w-full items-center gap-2 rounded-lg border border-border bg-card/60 px-2 text-[12.5px] outline-hidden transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring";

/** The muted detail after a chip's title: an agent, a kind, a value. The first to give way in a narrow chat. */
export function ChipDetail({ children }: { readonly children: ReactNode }) {
  return <span className="min-w-0 shrink-[100] truncate font-mono text-[11px] text-muted-foreground/80">{children}</span>;
}

/** A message sent or a reply read: a few muted lines on a rule, the whole text on hover. */
export function Quote({ text }: { readonly text: string }) {
  return (
    <p
      className="mt-1 line-clamp-3 border-border/70 border-l-2 pl-2.5 text-[12.5px] leading-[1.5] text-muted-foreground whitespace-pre-wrap"
      title={text}
    >
      {text}
    </p>
  );
}

/** A list tool's answer: its chips, wrapped, then how many it found beyond them. */
export function ChipList({
  total,
  empty,
  children,
}: {
  readonly total: number;
  readonly empty: string;
  readonly children: readonly ReactNode[];
}) {
  if (total === 0) return <span className="py-0.5 text-[12px] text-muted-foreground/80">{empty}</span>;
  const more = total - children.length;
  return (
    <div className="flex flex-wrap items-center gap-1.5 py-0.5">
      {children}
      {more > 0 ? <span className="text-[11.5px] text-muted-foreground/80">+{more} more</span> : null}
    </div>
  );
}

/** The filters a list tool takes beyond its scope (listQuery.ts on the core side). */
const LIST_FILTERS = ["search", "grep", "updated_after", "updated_before"] as const;

/** Whether a list call narrowed its results, so an empty answer means "nothing matched", not "nothing there". */
export function hasListFilter(args: Record<string, unknown>): boolean {
  return LIST_FILTERS.some((key) => stringArg(args, key) !== "");
}

/** How many chips a list shows before it says "+N more". */
export const LISTED_CHIPS = 6;

/** What an oren call says while it runs, and when it fails. */
export interface ToolVerbs {
  readonly running: string;
  readonly failed: string;
}

/** A call still running, or one that failed: its verb, what it was about, and what went wrong. */
export function PendingOrFailed(props: {
  readonly verbs: ToolVerbs;
  readonly failed: boolean;
  readonly subject?: string;
  readonly error?: string | undefined;
}) {
  return (
    <div className="py-0.5 text-[12.5px]">
      <span className={props.failed ? "font-medium text-destructive" : "animate-pulse font-medium text-muted-foreground"}>
        {props.failed ? props.verbs.failed : `${props.verbs.running}…`}
      </span>
      {props.subject ? <span className="ml-2 text-muted-foreground/80">{props.subject}</span> : null}
      {props.failed && props.error ? <p className="py-0.5 text-[12px] text-destructive">{props.error}</p> : null}
    </div>
  );
}

/** A string argument, trimmed; "" when absent. */
export function stringArg(args: Record<string, unknown>, key: string): string {
  const value = args[key];
  return typeof value === "string" ? value.trim() : "";
}
