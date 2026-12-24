/** The filter over a list or tree. */
import { SearchIcon, XIcon } from "lucide-react";
import type { Ref } from "react";

import { cn } from "~/lib/utils";

export function SearchBox({
  ref,
  label,
  value,
  onChange,
  onEnterList,
  className,
}: {
  ref?: Ref<HTMLInputElement>;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** ↓ or Enter: on to what was found. */
  onEnterList?: () => void;
  className?: string;
}) {
  return (
    <div className={cn("relative shrink-0", className)}>
      <SearchIcon className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground/70" />
      <input
        ref={ref}
        aria-label={label}
        className="h-7 w-full rounded-md border border-border/60 bg-background pr-6 pl-7 text-xs outline-none placeholder:text-muted-foreground/60 focus:border-primary/50"
        placeholder={label}
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "Enter") onEnterList?.();
          else if (event.key === "Escape") onChange("");
          else return;
          event.preventDefault();
        }}
      />
      {value ? (
        <button aria-label="Clear search" className="absolute top-1/2 right-1.5 -translate-y-1/2 text-muted-foreground hover:text-foreground" type="button" onClick={() => onChange("")}>
          <XIcon className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}
