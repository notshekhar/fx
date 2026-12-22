import { cn } from "~/lib/utils";

/** Green while a machine can be used, grey while it can't. */
export function MachineDot({ online, className }: { online: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("size-1.5 shrink-0 rounded-full", online ? "bg-emerald-500" : "bg-muted-foreground/35", className)}
    />
  );
}
