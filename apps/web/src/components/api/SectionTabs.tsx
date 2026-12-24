/** The parts of a request, a response or a page, as a row of underlined names. */
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { wheelSideways } from "../workbench/wheelSideways";

export interface Section<Id extends string> {
  readonly id: Id;
  readonly label: string;
  /** How many there are, or true for "something is in it". */
  readonly count?: number | boolean;
  /** Something in it is missing. */
  readonly problem?: boolean;
}

export function SectionTabs<Id extends string>({ sections, value, onChange, children }: { sections: readonly Section<Id>[]; value: Id; onChange: (id: Id) => void; children?: ReactNode }) {
  return (
    <div className="flex h-9 shrink-0 items-center gap-2 border-border/60 border-b pr-1.5 pl-1">
      <div className="flex h-full min-w-0 flex-1 items-center overflow-x-auto [scrollbar-width:none]" role="tablist" onWheel={wheelSideways}>
        {sections.map(({ id, label, count, problem }) => (
          <button
            key={id}
            aria-selected={id === value}
            className={cn(
              "relative flex h-full shrink-0 cursor-pointer items-center gap-1 px-2 text-xs outline-none after:absolute after:inset-x-2 after:bottom-0 after:h-px focus-visible:text-foreground",
              id === value ? "font-medium text-foreground after:bg-foreground" : "text-muted-foreground hover:text-foreground",
            )}
            role="tab"
            type="button"
            onClick={() => onChange(id)}
          >
            {label}
            {typeof count === "number" && count > 0 ? <span className="text-[10px] text-muted-foreground tabular-nums">{count}</span> : null}
            {problem ? <span aria-label="Something is missing" className="size-1.5 rounded-full bg-destructive" role="img" /> : count === true ? <span className="size-1 rounded-full bg-primary" /> : null}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}
