import { ChevronDownIcon } from "lucide-react";
import { cn } from "~/lib/utils";

const SHELF_TONES = {
  snoozed: {
    label: "text-xs font-medium text-blue-600 dark:text-blue-400",
    line: "h-px flex-1 bg-blue-500/20 dark:bg-blue-400/15",
    chevron: "size-3 text-blue-600 transition-transform dark:text-blue-400",
  },
  settled: {
    label: "text-xs font-medium text-muted-foreground/80",
    line: "h-px flex-1 bg-sidebar-border/60",
    chevron: "size-3 text-muted-foreground/80 transition-transform",
  },
};

/** The fold line above the snoozed or settled threads; closed, it carries the count. */
export function ShelfHeader(props: {
  shelf: keyof typeof SHELF_TONES;
  title: string;
  count: number;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { expanded, shelf, title } = props;
  const tone = SHELF_TONES[shelf];
  return (
    <li data-thread-selection-safe className="list-none">
      <button
        type="button"
        onClick={props.onToggle}
        aria-expanded={expanded}
        data-testid={`sidebar-v2-${shelf}-shelf-toggle`}
        className="mb-1 mt-3 flex w-full cursor-pointer items-center gap-2 px-2.5 text-left"
      >
        <span className={tone.label}>{expanded ? title : `${title} (${props.count})`}</span>
        <span className={tone.line} />
        <ChevronDownIcon aria-hidden className={cn(tone.chevron, expanded && "rotate-180")} />
      </button>
    </li>
  );
}
