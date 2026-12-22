import type {
  EnvironmentId,
  MessageId,
  ScopedThreadRef,
  ServerProviderSkill,
  TurnId,
} from "@loop/contracts";
import { createContext } from "react";
import type { TimelineAgent } from "../TimelineGutter";
import { ExpandedImagePreview } from "../ExpandedImagePreview";
import type { TimestampFormat } from "@loop/contracts/settings";

// ---------------------------------------------------------------------------
// Context — shared state consumed by every row component via Context.
// Propagates through LegendList's memo boundaries for shared callbacks and
// non-row-scoped state. `nowIso` is intentionally excluded — self-ticking
// components (WorkingTimer, LiveElapsed) handle it.
// ---------------------------------------------------------------------------

export interface TimelineRowSharedState {
  timestampFormat: TimestampFormat;
  routeThreadKey: string;
  threadRef: ScopedThreadRef | null;
  markdownCwd: string | undefined;
  resolvedTheme: "light" | "dark";
  workspaceRoot: string | undefined;
  skills: ReadonlyArray<Pick<ServerProviderSkill, "name" | "displayName">>;
  activeThreadEnvironmentId: EnvironmentId;
  onRevertUserMessage: (messageId: MessageId) => void;
  onImageExpand: (preview: ExpandedImagePreview) => void;
  onOpenTurnDiff: (turnId: TurnId, filePath?: string) => void;
  onToggleTurnFold: (turnId: TurnId) => void;
  onToggleWorkGroup: (groupId: string, anchorElement?: HTMLElement) => void;
  /** The agent whose mark opens a reply that names none (before oren recorded it). */
  agent: TimelineAgent | null;
  /** Every provider instance as a gutter agent: a reply is drawn with the one that wrote it. */
  agentsByInstance: ReadonlyMap<string, TimelineAgent>;
}

export interface TimelineRowActivityState {
  isWorking: boolean;
  isRevertingCheckpoint: boolean;
  activeTurnInProgress: boolean;
  latestTurnId: TurnId | null;
}

export const TimelineRowCtx = createContext<TimelineRowSharedState>(null!);
export const TimelineRowActivityCtx = createContext<TimelineRowActivityState>(null!);
