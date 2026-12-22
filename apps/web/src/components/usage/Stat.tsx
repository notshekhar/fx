import type { ReactNode } from "react";

/** One figure with its label: the tiles across the top of each Usage section. */
export function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-md border border-border/50 px-3 py-2.5">
      <p className="text-[11px] tracking-wide text-muted-foreground/80 uppercase">{label}</p>
      <p className="mt-0.5 text-lg font-medium tabular-nums">{value}</p>
      {hint ? <p className="text-[11px] text-muted-foreground/80">{hint}</p> : null}
    </div>
  );
}

export function StatRow({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-2 px-3 sm:grid-cols-4 sm:px-4">{children}</div>;
}

export function Note({ children }: { children: string }) {
  return <p className="px-3 py-2 text-[13px] text-muted-foreground/80 sm:px-4">{children}</p>;
}
