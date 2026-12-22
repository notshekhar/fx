import type { WorkLogEntry } from "../../../session-logic";
import type { ChatMessage, ProposedPlan, TurnDiffSummary } from "../../../types";
import type { OrchestrationLatestTurn, TurnId } from "@loop/contracts";

export type TimelineLatestTurn = Pick<
  OrchestrationLatestTurn,
  "turnId" | "state" | "startedAt" | "completedAt"
>;

/**
 * What sits in a row's gutter, Delta's way: your avatar beside your
 * messages, the agent's mark on the first row of each reply, nothing on the
 * rest of the reply.
 */
export type GutterMark = "avatar" | "agent";

export type MessagesTimelineRow = (
  | {
      kind: "work";
      id: string;
      createdAt: string;
      groupedEntries: WorkLogEntry[];
      /** The turn is still working on this run — its header says "Working for". */
      live?: boolean;
    }
  | {
      kind: "work-toggle";
      id: string;
      createdAt: string;
      groupId: string;
      hiddenCount: number;
      expanded: boolean;
      onlyToolEntries: boolean;
    }
  | {
      kind: "turn-fold";
      id: string;
      createdAt: string;
      turnId: TurnId;
      label: string;
      expanded: boolean;
    }
  | {
      kind: "message";
      id: string;
      createdAt: string;
      message: ChatMessage;
      durationStart: string;
      showAssistantMeta: boolean;
      showAssistantCopyButton: boolean;
      assistantCopyStreaming: boolean;
      assistantTurnDiffSummary?: TurnDiffSummary | undefined;
      revertTurnCount?: number | undefined;
    }
  | {
      kind: "proposed-plan";
      id: string;
      createdAt: string;
      proposedPlan: ProposedPlan;
    }
  | { kind: "working"; id: string; createdAt: string | null; label?: string }
) & {
  mark?: GutterMark;
  /** On a reply's first row: the provider instance that wrote the reply, for its avatar. */
  markAgent?: string;
};

export type TimelineRowOf<Kind extends MessagesTimelineRow["kind"]> = Extract<
  MessagesTimelineRow,
  { kind: Kind }
>;
