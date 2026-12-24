/** What a panel says in place of its content: nothing here yet, loading, or what went wrong. */
import type { ReactNode } from "react";

export function Centered({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-muted-foreground text-xs">{children}</div>;
}
