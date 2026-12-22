import type { EnvironmentId, MessageId, ServerProviderSkill, TurnId } from "@loop/contracts";
import type { ReactNode, RefObject } from "react";
import type { LegendListRef } from "@legendapp/list/react";
import type { TimelineAgent } from "../TimelineGutter";
import type { TurnDiffSummary } from "../../../types";
import { ExpandedImagePreview } from "../ExpandedImagePreview";
import type { TimestampFormat } from "@loop/contracts/settings";
import type { TimelineEntry } from "../../../session-logic";
import type { TimelineLatestTurn } from "./rowTypes";

export interface MessagesTimelineProps {
  isWorking: boolean;
  activeTurnInProgress: boolean;
  activeTurnStartedAt: string | null;
  listRef: RefObject<LegendListRef | null>;
  timelineEntries: TimelineEntry[];
  latestTurn: TimelineLatestTurn | null;
  runningTurnId: TurnId | null;
  turnDiffSummaryByAssistantMessageId: Map<MessageId, TurnDiffSummary>;
  routeThreadKey: string;
  onOpenTurnDiff: (turnId: TurnId, filePath?: string) => void;
  revertTurnCountByUserMessageId: Map<MessageId, number>;
  onRevertUserMessage: (messageId: MessageId) => void;
  isRevertingCheckpoint: boolean;
  onImageExpand: (preview: ExpandedImagePreview) => void;
  activeThreadEnvironmentId: EnvironmentId;
  markdownCwd: string | undefined;
  resolvedTheme: "light" | "dark";
  timestampFormat: TimestampFormat;
  workspaceRoot: string | undefined;
  skills?: ReadonlyArray<Pick<ServerProviderSkill, "name" | "displayName">>;
  anchorMessageId: MessageId | null;
  onAnchorReady: (messageId: MessageId, anchorIndex: number) => void;
  onAnchorSizeChanged: (messageId: MessageId, size: number) => void;
  contentInsetEndAdjustment: number;
  onIsAtEndChange: (isAtEnd: boolean) => void;
  /**
   * Whether the view follows the live end. The caller owns the answer: only a
   * gesture of the reader's (wheel, touch, the scrollbar) turns it off, and
   * reaching the end again turns it back on.
   */
  followsLiveEnd: () => boolean;
  onManualNavigation: () => void;
  /** The input's element (ChatView portals it there); moved into the footer. */
  composerDock?: HTMLElement | null;
  /** Drawn under the input while the thread is empty. */
  emptyThreadStart?: ReactNode;
  /** Put the caret in the input: a click on the blank canvas below it asks for that. */
  onFocusInput?: () => void;
  topFadeEnabled?: boolean;
  agent?: TimelineAgent | null;
  agentsByInstance?: ReadonlyMap<string, TimelineAgent>;
}
