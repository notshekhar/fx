/**
 * The agent's plan usage, beside the send key (where Delta keeps it): a small
 * dot gauge of what is left in the tightest window, opening to every window
 * the agent reports (ACP `quota/status`) — the 5-hour and weekly limits, and
 * per-model weekly ones such as "Fable weekly".
 *
 * Hidden when the agent reports nothing to draw: an agent without quota
 * support, a login that can't read its limits, or before the first answer.
 */
import { useEffect, useState } from "react";

import { useAgentQuota, type QuotaMeter, type QuotaPool } from "~/loop/agentAccount";
import { cn } from "~/lib/utils";
import { ZedArrowUpRight } from "../icons/zed";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { ComposerControl } from "./ComposerControl";

/** Re-read while the composer is open; the adapter also pushes changes after each turn. */
const REFRESH_MS = 2 * 60_000;
const DOTS = 10;

function percentLeft(meter: QuotaMeter): number {
  return Math.max(0, Math.min(100, 100 - (meter.usedPercent ?? 0)));
}

function resetLabel(resetsAt: string | null | undefined): string | null {
  if (!resetsAt) return null;
  const date = new Date(resetsAt);
  if (Number.isNaN(date.getTime())) return null;
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (sameDay) return `Resets today at ${time}`;
  const day = date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  return `Resets ${day} at ${time}`;
}

/** How full a gauge reads: calm, low, or out. */
function tone(left: number): "ok" | "low" | "out" {
  return left <= 0 ? "out" : left < 25 ? "low" : "ok";
}

const TONE_TEXT = {
  ok: "text-muted-foreground",
  low: "text-warning",
  out: "text-destructive",
} as const;

const TONE_FILL = {
  ok: "bg-foreground/70",
  low: "bg-warning",
  out: "bg-destructive",
} as const;

/** Two rows of five dots, lit from the left by what is left. */
function DotGauge({ left }: { readonly left: number }) {
  const lit = Math.round((left / 100) * DOTS);
  return (
    <svg aria-hidden="true" viewBox="0 0 19 7" className="h-[7px] w-[19px] shrink-0">
      {Array.from({ length: DOTS }, (_, index) => {
        const column = Math.floor(index / 2);
        const row = index % 2;
        return (
          <circle
            key={index}
            cx={1.5 + column * 4}
            cy={1.5 + row * 4}
            r={1.25}
            fill="currentColor"
            opacity={index < lit ? 1 : 0.25}
          />
        );
      })}
    </svg>
  );
}

function MeterRow({
  title,
  meter,
  url,
}: {
  readonly title: string;
  readonly meter: QuotaMeter;
  readonly url?: string | null | undefined;
}) {
  const left = percentLeft(meter);
  const reset = resetLabel(meter.resetsAt);
  return (
    <div className="space-y-1.5 py-2.5 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-4 text-xs">
        <span className="flex items-center gap-1 text-foreground">
          {title}
          {url ? (
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              aria-label="Open usage page"
              className="text-muted-foreground transition-colors hover:text-foreground"
            >
              <ZedArrowUpRight className="size-3" />
            </a>
          ) : null}
        </span>
        <span className={cn("tabular-nums", TONE_TEXT[tone(left)])}>{Math.round(left)}% left</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full", TONE_FILL[tone(left)])} style={{ width: `${left}%` }} />
      </div>
      {reset ? <div className="text-[11px] text-muted-foreground">{reset}</div> : null}
    </div>
  );
}

/** A pool's meters as rows: the plan's own windows by name, a per-model pool by its label. */
function poolRows(pool: QuotaPool, isFirstWithUrl: boolean) {
  const isPlan = pool.poolId === "plan";
  return pool.meters.map((meter, index) => (
    <MeterRow
      key={`${pool.poolId}:${meter.meterId}`}
      title={isPlan ? (meter.label ?? meter.meterId) : (pool.label ?? meter.label ?? meter.meterId)}
      meter={meter}
      url={isFirstWithUrl && index === 0 ? pool.url : undefined}
    />
  ));
}

export function ComposerUsageMeter({ agentId }: { readonly agentId: string }) {
  const { value: quotas, reload } = useAgentQuota(agentId);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => void reload(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [reload]);

  const quota = quotas.find((entry) => entry.agentId === agentId);
  const pools = (quota?.pools ?? []).filter((pool) => pool.meters.length > 0);
  if (!quota || pools.length === 0) return null;

  const meters = pools.flatMap((pool) => pool.meters);
  const tightest = Math.min(...meters.map(percentLeft));
  const notes = (quota.pools ?? []).filter((pool) => pool.meters.length === 0 && pool.state === "exhausted");

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void reload();
      }}
    >
      <PopoverTrigger
        render={
          <ComposerControl
            type="button"
            aria-label={`${quota.name} usage: ${Math.round(tightest)}% left`}
            className={cn("shrink-0 px-2", TONE_TEXT[tone(tightest)])}
          />
        }
      >
        <DotGauge left={tightest} />
      </PopoverTrigger>
      <PopoverPopup align="end" side="top" className="w-72">
        <div className="space-y-3">
          <div className="text-sm font-medium text-foreground">{quota.name} usage</div>
          <div className="divide-y divide-border">
            {pools.flatMap((pool, index) => poolRows(pool, index === pools.findIndex((p) => p.url)))}
          </div>
          {notes.map((pool) => (
            <div key={pool.poolId} className="text-[11px] text-destructive">
              {pool.label ?? pool.poolId} used up
            </div>
          ))}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
