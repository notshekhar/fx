import type { ServerProviderSkill } from "@loop/contracts";
import { parseScopedThreadKey } from "@loop/runtime/environment";
import { useMemo } from "react";
import type { TimelineAgent } from "../TimelineGutter";
import type { TimelineRowActivityState, TimelineRowSharedState } from "./rowContext";
import type { MessagesTimelineProps } from "./timelineProps";
import type { TimelineExpansion } from "./useTimelineExpansion";

const NO_AGENTS: ReadonlyMap<string, TimelineAgent> = new Map();
const EMPTY_TIMELINE_SKILLS: ReadonlyArray<Pick<ServerProviderSkill, "name" | "displayName">> = [];

/** What the rows read through context: it changes only when one of its values does. */
export function useTimelineRowState(
  {
    isWorking,
    isRevertingCheckpoint,
    activeTurnInProgress,
    latestTurn,
    timestampFormat,
    routeThreadKey,
    markdownCwd,
    resolvedTheme,
    workspaceRoot,
    skills = EMPTY_TIMELINE_SKILLS,
    activeThreadEnvironmentId,
    onRevertUserMessage,
    onImageExpand,
    onOpenTurnDiff,
    agent = null,
    agentsByInstance = NO_AGENTS,
  }: MessagesTimelineProps,
  { onToggleTurnFold, onToggleWorkGroup }: TimelineExpansion,
) {
  const sharedState = useMemo<TimelineRowSharedState>(
    () => ({
      timestampFormat,
      routeThreadKey,
      threadRef: parseScopedThreadKey(routeThreadKey),
      markdownCwd,
      resolvedTheme,
      workspaceRoot,
      skills,
      activeThreadEnvironmentId,
      onRevertUserMessage,
      onImageExpand,
      onOpenTurnDiff,
      onToggleTurnFold,
      onToggleWorkGroup,
      agent,
      agentsByInstance,
    }),
    [
      agent,
      agentsByInstance,
      timestampFormat,
      routeThreadKey,
      markdownCwd,
      resolvedTheme,
      workspaceRoot,
      skills,
      activeThreadEnvironmentId,
      onRevertUserMessage,
      onImageExpand,
      onOpenTurnDiff,
      onToggleTurnFold,
      onToggleWorkGroup,
    ],
  );
  const activityState = useMemo<TimelineRowActivityState>(
    () => ({
      isWorking,
      isRevertingCheckpoint,
      activeTurnInProgress,
      latestTurnId: latestTurn?.turnId ?? null,
    }),
    [activeTurnInProgress, isRevertingCheckpoint, isWorking, latestTurn?.turnId],
  );
  return { sharedState, activityState };
}
