import { useCallback, useState } from "react";

import { cn } from "~/lib/utils";
import {
  type ContextWindowSnapshot,
  formatContextWindowTokens,
} from "~/lib/contextWindow";
import { loopCall } from "~/loop/transport";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";

/** A plan window the agent reported (Claude's 5-hour and 7-day). */
interface PlanLimit {
  readonly id: string;
  /** 0–1. */
  readonly utilization: number;
  /** Epoch seconds. */
  readonly resetsAt?: number;
}

/** oren core's `usage.session`: what the thread has cost, and its agent's plan and compaction. */
interface ThreadUsage {
  readonly turns: number;
  /** How many of the turns came with a price. */
  readonly pricedTurns: number;
  readonly costUsd: number | null;
  readonly limits: readonly PlanLimit[];
  readonly compactsAutomatically: boolean;
}

function formatCost(usd: number): string {
  if (usd > 0 && usd < 0.01) return "<$0.01";
  return `$${usd.toFixed(2)}`;
}

/**
 * The thread's usage, read when the popover opens (a finished turn changes
 * it, so a cached answer would go stale) — not polled while it's closed.
 */
function useThreadUsage(sessionId: string | null | undefined) {
  const [threadUsage, setThreadUsage] = useState<ThreadUsage | null>(null);
  const refresh = useCallback(() => {
    if (!sessionId) return;
    void loopCall<ThreadUsage>("usage.session", { sessionId })
      .then(setThreadUsage)
      .catch(() => undefined);
  }, [sessionId]);
  return { threadUsage, refresh };
}

/** `4 turns`, or `2 of 4 turns` when some ran on an agent that gives no price. */
function pricedTurnsLabel({ turns, pricedTurns }: ThreadUsage): string {
  const noun = turns === 1 ? "turn" : "turns";
  return pricedTurns === turns ? `${turns} ${noun}` : `${pricedTurns} of ${turns} ${noun}`;
}

function formatPercentage(value: number | null): string | null {
  if (value === null || !Number.isFinite(value)) {
    return null;
  }
  if (value < 10) {
    return `${value.toFixed(1).replace(/\.0$/, "")}%`;
  }
  return `${Math.round(value)}%`;
}

export function ContextWindowMeter(props: {
  /** Null before the thread's first turn: an empty ring, as Delta shows it. */
  usage: ContextWindowSnapshot | null;
  providerDisplayName?: string | null;
  /** oren core's session id for the thread; absent for a draft, which has no spend or context to compact. */
  sessionId?: string | null;
  /** A turn is running: compacting now would be refused. */
  busy?: boolean;
}) {
  const { usage, providerDisplayName, sessionId, busy = false } = props;
  const { threadUsage, refresh } = useThreadUsage(sessionId);
  const [compacting, setCompacting] = useState(false);
  if (!usage) return <EmptyContextWindowMeter />;
  const compact = () => {
    if (!sessionId || busy || compacting) return;
    setCompacting(true);
    // Untimed in the transport: a compaction can take a minute. Its progress
    // and result arrive as the thread's own compaction events.
    void loopCall("session.compact", { sessionId })
      .catch(() => undefined)
      .finally(() => setCompacting(false));
  };
  const usedPercentage = formatPercentage(usage.usedPercentage);
  const normalizedPercentage = Math.max(0, Math.min(100, usage.usedPercentage ?? 0));
  const radius = 9.75;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - normalizedPercentage / 100);
  const isOverloaded = normalizedPercentage > 90;
  const usageColor = isOverloaded
    ? "var(--color-red-500)"
    : "color-mix(in oklab, var(--color-muted-foreground) 72%, transparent)";

  return (
    <Popover
      onOpenChange={(open) => {
        if (open) refresh();
      }}
    >
      <PopoverTrigger
        openOnHover
        delay={150}
        // Long enough to move onto the popup and reach its Compact button.
        closeDelay={150}
        render={
          <button
            type="button"
            className={cn(
              "inline-flex size-6 cursor-pointer items-center justify-center rounded-full border border-transparent text-muted-foreground outline-none transition-colors",
              "hover:bg-accent data-[pressed]:bg-accent",
              "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
            )}
            aria-label={
              usage.maxTokens !== null && usedPercentage
                ? `Context window ${usedPercentage} used`
                : `Context window ${formatContextWindowTokens(usage.usedTokens)} tokens used`
            }
          >
            <span className="relative flex size-3.5 items-center justify-center">
              <svg
                viewBox="0 0 24 24"
                className="-rotate-90 absolute inset-0 size-full transform-gpu"
                aria-hidden="true"
              >
                <circle
                  cx="12"
                  cy="12"
                  r={radius}
                  fill="none"
                  stroke="color-mix(in oklab, var(--color-muted-foreground) 24%, transparent)"
                  strokeWidth="3"
                />
                <circle
                  cx="12"
                  cy="12"
                  r={radius}
                  fill="none"
                  stroke={usageColor}
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className="transition-[stroke-dashoffset,stroke] duration-500 ease-out motion-reduce:transition-none"
                />
              </svg>
            </span>
          </button>
        }
      />
      <PopoverPopup
        tooltipStyle
        side="top"
        align="end"
        viewportClassName="p-0"
        className="w-72 max-w-none text-left whitespace-normal"
      >
        <ContextDetails
          usage={usage}
          usedPercentage={usedPercentage}
          normalizedPercentage={normalizedPercentage}
          usageColor={usageColor}
          providerDisplayName={providerDisplayName ?? null}
          threadUsage={threadUsage}
          compact={sessionId ? { run: compact, busy, compacting } : null}
        />
      </PopoverPopup>
    </Popover>
  );
}

/** The ring before any turn has reported its context: empty, with a note on hover. */
function EmptyContextWindowMeter() {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={150}
        closeDelay={0}
        render={
          <button
            type="button"
            aria-label="Context window: nothing used yet"
            className={cn(
              "inline-flex size-6 cursor-pointer items-center justify-center rounded-full border border-transparent text-muted-foreground outline-none transition-colors",
              "hover:bg-accent data-[pressed]:bg-accent",
              "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
            )}
          >
            <svg viewBox="0 0 24 24" className="size-3.5" aria-hidden="true">
              <circle
                cx="12"
                cy="12"
                r={9.75}
                fill="none"
                stroke="color-mix(in oklab, var(--color-muted-foreground) 24%, transparent)"
                strokeWidth="3"
              />
            </svg>
          </button>
        }
      />
      <PopoverPopup
        tooltipStyle
        side="top"
        align="end"
        viewportClassName="p-0"
        className="w-56 max-w-none text-left whitespace-normal"
      >
        <div className="flex flex-col gap-1 p-[var(--floating-content-inset)]">
          <div className="font-medium text-muted-foreground text-xs">Context Window</div>
          <div className="text-[11px] text-muted-foreground/80">
            Nothing used yet. Fills as the conversation grows.
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/** `claude-haiku-5-5` → `Haiku 5.5`; other ids as they are. */
function modelLabel(model: string): string {
  const match = /^claude-([a-z]+)-(\d+)(?:-(\d+))?/.exec(model);
  if (!match) return model;
  const family = match[1]!;
  return `${family.charAt(0).toUpperCase()}${family.slice(1)} ${match[2]}${match[3] ? `.${match[3]}` : ""}`;
}

/** `five_hour` → `5-hour`, `seven_day_opus` → `7-day Opus`. */
function limitLabel(id: string): string {
  const words = id.split("_");
  const numbers: Record<string, string> = { one: "1", five: "5", seven: "7", thirty: "30" };
  if (words.length >= 2 && numbers[words[0]!]) {
    const rest = words.slice(2).map((word) => word.charAt(0).toUpperCase() + word.slice(1));
    return [`${numbers[words[0]!]}-${words[1]}`, ...rest].join(" ");
  }
  return words.join(" ");
}

/** When a plan window resets: relative within a day, else the day and hour. */
function resetLabel(epochSeconds: number, now = Date.now()): string {
  const ms = epochSeconds * 1000 - now;
  if (ms <= 0) return "now";
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `in ${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `in ${hours}h ${minutes % 60}m`;
  return new Date(epochSeconds * 1000).toLocaleString(undefined, { weekday: "short", hour: "numeric" });
}

function SectionLabel({ children }: { children: string }) {
  return (
    <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-muted-foreground/80">
      {children}
    </div>
  );
}

function Row(props: { label: string; value: string; swatch?: string; dim?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 text-[11px] leading-5">
      <span className="flex items-center gap-1.5 text-muted-foreground/80">
        {props.swatch ? (
          <span aria-hidden className="size-1.5 rounded-full" style={{ backgroundColor: props.swatch }} />
        ) : null}
        {props.label}
      </span>
      <span
        className={cn(
          "tabular-nums",
          props.dim ? "text-muted-foreground/80" : "font-medium text-foreground/85",
        )}
      >
        {props.value}
      </span>
    </div>
  );
}

/** Shades of the text colour, so the breakdown reads in any theme. */
const SHADE = (percent: number) => `color-mix(in oklab, var(--color-foreground) ${percent}%, transparent)`;

/**
 * What the last turn sent and got back, added up over its model calls. Each
 * call reads the conversation again, so a turn with many steps passes the
 * window's own size: said outright, or it reads as a wrong context figure.
 */
function LastTurn({ usage }: { usage: ContextWindowSnapshot }) {
  const parts = [
    { label: "Cache read", value: usage.lastCachedInputTokens ?? null, color: SHADE(22) },
    { label: "Cache write", value: usage.lastCacheWriteTokens, color: SHADE(42) },
    { label: "Input", value: usage.lastInputTokens ?? null, color: SHADE(65) },
    { label: "Output", value: usage.lastOutputTokens ?? null, color: "var(--color-sky-500)" },
  ].filter((part): part is { label: string; value: number; color: string } => part.value !== null);
  if (parts.length === 0) return null;
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const reasoning = usage.lastReasoningOutputTokens ?? null;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <SectionLabel>Last turn, all steps</SectionLabel>
        <span className="text-[10px] tabular-nums text-muted-foreground/80">
          {formatContextWindowTokens(total)} tokens
        </span>
      </div>
      {total > 0 ? (
        <div className="flex h-1.5 w-full gap-px overflow-hidden rounded-full bg-muted/60">
          {parts.map((part) =>
            part.value > 0 ? (
              <div
                key={part.label}
                className="h-full min-w-[3px]"
                style={{ width: `${(part.value / total) * 100}%`, backgroundColor: part.color }}
              />
            ) : null,
          )}
        </div>
      ) : null}
      <div>
        {parts.map((part) => (
          <Row
            key={part.label}
            label={part.label}
            value={formatContextWindowTokens(part.value)}
            swatch={part.color}
            dim={part.value === 0}
          />
        ))}
        {reasoning !== null && reasoning > 0 ? (
          <Row label="Reasoning, in output" value={formatContextWindowTokens(reasoning)} />
        ) : null}
      </div>
      {total > usage.usedTokens ? (
        <div className="text-[11px] leading-4 text-muted-foreground/80">
          Every step reads the conversation again, so this adds up to more than the context.
        </div>
      ) : null}
    </div>
  );
}

function Limits({ limits }: { limits: ReadonlyArray<PlanLimit> }) {
  return (
    <div className="flex flex-col gap-1.5">
      <SectionLabel>Plan limits</SectionLabel>
      {limits.map((limit) => {
        const percent = Math.max(0, Math.min(100, limit.utilization * 100));
        const color = percent >= 90 ? "var(--color-red-500)" : percent >= 70 ? "var(--color-amber-500)" : SHADE(60);
        return (
          <div key={limit.id} className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-3 text-[11px] leading-4">
              <span className="text-muted-foreground/80">{limitLabel(limit.id)}</span>
              <span className="tabular-nums">
                <span className="font-medium text-foreground/85">{Math.round(percent)}%</span>
                {limit.resetsAt !== undefined ? (
                  <span className="text-muted-foreground/80"> · resets {resetLabel(limit.resetsAt)}</span>
                ) : null}
              </span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-muted/60">
              <div className="h-full rounded-full" style={{ width: `${percent}%`, backgroundColor: color }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Everything the agent reports about the thread's context, usage and plan. */
function ContextDetails(props: {
  usage: ContextWindowSnapshot;
  usedPercentage: string | null;
  normalizedPercentage: number;
  usageColor: string;
  providerDisplayName: string | null;
  threadUsage: ThreadUsage | null;
  compact: { run: () => void; busy: boolean; compacting: boolean } | null;
}) {
  const { usage, usedPercentage, normalizedPercentage, usageColor, threadUsage, compact } = props;
  const divider = <div className="-mx-[var(--floating-content-inset)] h-px bg-border/60" />;
  return (
    <div className="flex flex-col gap-3 p-[var(--floating-content-inset)]">
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <SectionLabel>Context window</SectionLabel>
          {usage.model ? (
            <span className="truncate rounded-sm bg-muted/70 px-1.5 py-px text-[10px] text-muted-foreground">
              {modelLabel(usage.model)}
            </span>
          ) : null}
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <div className="tabular-nums">
            <span className="text-lg font-semibold leading-none text-foreground">
              {formatContextWindowTokens(usage.usedTokens)}
            </span>
            {usage.maxTokens != null ? (
              <span className="text-xs text-muted-foreground/80">
                {" "}
                / {formatContextWindowTokens(usage.maxTokens ?? null)}
              </span>
            ) : null}
          </div>
          {usedPercentage ? (
            <span className="text-sm font-medium tabular-nums" style={{ color: usageColor }}>
              {usedPercentage}
            </span>
          ) : null}
        </div>
        {usage.maxTokens != null ? (
          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-muted/60"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(normalizedPercentage)}
            aria-label="Context window usage"
          >
            <div
              className="h-full rounded-full transition-[width,background-color] duration-500 ease-out motion-reduce:transition-none"
              style={{ width: `${Math.max(normalizedPercentage, 1)}%`, backgroundColor: usageColor }}
            />
          </div>
        ) : null}
        <div className="text-[11px] text-muted-foreground/80">
          {usage.remainingTokens !== null ? `${formatContextWindowTokens(usage.remainingTokens)} left` : null}
          {usage.remainingTokens !== null && threadUsage?.compactsAutomatically ? " · " : null}
          {threadUsage?.compactsAutomatically
            ? `${props.providerDisplayName ?? "The agent"} compacts automatically`
            : null}
        </div>
      </div>

      {usage.lastInputTokens != null || usage.lastOutputTokens != null ? (
        <>
          {divider}
          <LastTurn usage={usage} />
        </>
      ) : null}

      {threadUsage && threadUsage.costUsd !== null ? (
        <>
          {divider}
          <div className="flex items-baseline justify-between gap-3">
            <SectionLabel>Thread spend</SectionLabel>
            <span className="tabular-nums text-[11px]">
              <span className="font-medium text-foreground/85">{formatCost(threadUsage.costUsd)}</span>
              <span className="text-muted-foreground/80">
                {" "}
                · {pricedTurnsLabel(threadUsage)}
              </span>
            </span>
          </div>
        </>
      ) : null}

      {threadUsage && threadUsage.limits.length > 0 ? (
        <>
          {divider}
          <Limits limits={threadUsage.limits} />
        </>
      ) : null}

      {compact ? (
        <Button
          type="button"
          size="xs"
          variant="outline"
          className="w-full"
          disabled={compact.busy || compact.compacting}
          onClick={compact.run}
        >
          {compact.compacting ? "Compacting…" : compact.busy ? "Compact after this turn" : "Compact now"}
        </Button>
      ) : null}
    </div>
  );
}
