/**
 * The composer's banners for what keeps a thread going without the person:
 * its `/goal` (Pause / Resume / Clear) and a usage-limit stop with t3code's
 * actions and wording — Resume, Resume at reset, Snooze until reset.
 */
import { GaugeIcon, TargetIcon } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import {
  controlGoal,
  resumeAfterLimit,
  setLimitAutoResume,
  setLimitSnooze,
  useThreadState,
  type LoopGoal,
  type LoopUsageLimit,
} from "../../loop/threadState";
import { snoozeWakeDescription } from "../Sidebar.snooze";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import type { ComposerBannerStackItem } from "./ComposerBannerStack";

/** The goal's and the usage limit's banners for the thread, goal first. */
export function useThreadStateBannerItems(sessionId: string | null): ComposerBannerStackItem[] {
  const { goal, limit } = useThreadState(sessionId);
  const resetPassed = useDeadlinePassed(limit?.resetAt ?? null);
  return useMemo(() => {
    if (!sessionId) return [];
    return [
      ...(goal ? [goalBannerItem(sessionId, goal)] : []),
      ...(limit ? [usageLimitBannerItem(sessionId, limit, resetPassed)] : []),
    ];
  }, [sessionId, goal, limit, resetPassed]);
}

const GOAL_TITLES: Record<LoopGoal["status"], string> = {
  active: "Working toward a goal",
  paused: "Goal paused",
  complete: "Goal met",
  blocked: "Goal blocked",
  limited: "Goal not met yet",
};

function goalBannerItem(sessionId: string, goal: LoopGoal): ComposerBannerStackItem {
  const turns = `${goal.turns} turn${goal.turns === 1 ? "" : "s"}`;
  const detail =
    goal.status === "limited"
      ? `Stopped after ${turns}. ${goal.objective}`
      : goal.note && (goal.status === "complete" || goal.status === "blocked")
        ? `${goal.objective} — ${goal.note}`
        : `${goal.objective} · ${turns}`;
  const act = (action: "pause" | "resume" | "clear") => () =>
    void run(() => controlGoal(sessionId, action), "Could not change the goal");
  const canResume = goal.status !== "active" && goal.status !== "complete";
  return {
    id: `goal:${sessionId}`,
    variant: goal.status === "complete" ? "success" : goal.status === "active" ? "info" : "warning",
    icon: <TargetIcon />,
    title: GOAL_TITLES[goal.status],
    description: detail,
    actions: (
      <Actions>
        {goal.status === "active" ? <Action onClick={act("pause")}>Pause</Action> : null}
        {canResume ? <Action onClick={act("resume")}>Resume</Action> : null}
        <Action onClick={act("clear")}>Clear</Action>
      </Actions>
    ),
  };
}

function usageLimitBannerItem(sessionId: string, limit: LoopUsageLimit, resetPassed: boolean): ComposerBannerStackItem {
  const canSchedule = limit.resetAt !== null && !resetPassed;
  const snoozed = limit.snoozedUntil !== null && limit.snoozedUntil === limit.resetAt && !resetPassed;
  return {
    id: `usage-limit:${sessionId}`,
    variant: "warning",
    icon: <GaugeIcon />,
    title: "Usage limit reached",
    description: resetDescription(limit, resetPassed),
    actions: (
      <Actions>
        <Action onClick={() => void run(() => resumeAfterLimit(sessionId), "Could not resume the thread")}>
          {resetPassed || limit.resetAt === null ? "Resume now" : "Resume"}
        </Action>
        {canSchedule ? (
          <Action
            onClick={() =>
              void run(() => setLimitAutoResume(sessionId, !limit.autoResume), "Could not change auto-resume")
            }
          >
            {limit.autoResume ? "Cancel auto-resume" : "Resume at reset"}
          </Action>
        ) : null}
        {canSchedule || snoozed ? (
          <Action onClick={() => void run(() => setLimitSnooze(sessionId, !snoozed), "Could not snooze thread")}>
            {snoozed ? "Wake now" : "Snooze until reset"}
          </Action>
        ) : null}
      </Actions>
    ),
  };
}

/** t3code's lines: "Resumes …" once auto-resume is on, "Resets …" before, "Reset …" after. */
function resetDescription(limit: LoopUsageLimit, resetPassed: boolean): string {
  if (limit.resetAt === null) return "Reset time unavailable; retry manually";
  const time = snoozeWakeDescription(new Date(limit.resetAt).toISOString(), new Date());
  if (resetPassed) return `Reset ${time}`;
  return limit.autoResume ? `Resumes ${time}` : `Resets ${time}`;
}

async function run(action: () => Promise<unknown>, failure: string): Promise<void> {
  try {
    await action();
  } catch (cause) {
    toastManager.add({
      type: "error",
      title: failure,
      description: cause instanceof Error ? cause.message : "An error occurred.",
    });
  }
}

function Actions({ children }: { children: ReactNode }) {
  return <span className="flex flex-wrap items-center gap-1.5">{children}</span>;
}

function Action({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <Button size="xs" variant="outline" onClick={onClick}>
      {children}
    </Button>
  );
}

/** Whether `deadline` (epoch ms) has passed, re-rendering the moment it does. */
function useDeadlinePassed(deadline: number | null): boolean {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === null || deadline <= Date.now()) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(deadline - Date.now() + 50, 2_147_483_647));
    return () => clearTimeout(timer);
  }, [deadline, now]);
  return deadline !== null && deadline <= now;
}
