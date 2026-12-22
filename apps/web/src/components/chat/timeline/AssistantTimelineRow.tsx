import type { TurnId } from "@loop/contracts";
import { memo, use, useState, type ReactNode } from "react";
import type { TurnDiffSummary } from "../../../types";
import ChatMarkdown from "../../ChatMarkdown";
import { GenUiScopeContext } from "../genui/genuiContext";
import { ChangedFilesCard } from "../ChangedFilesTree";
import { shouldAutoExpandChangedFiles } from "../changedFilesPresentation";
import { MessageCopyButton } from "../MessageCopyButton";
import { ForkedThreadsMenu, ForkReplyButton } from "../../loop/BranchControls";
import { useUiStateStore } from "~/uiStateStore";
import { MessageTime } from "./MessageTime";
import { resolveAssistantMessageCopyState } from "./messageMeta";
import { TimelineRowActivityCtx, TimelineRowCtx } from "./rowContext";
import type { TimelineRowOf } from "./rowTypes";

export function AssistantTimelineRow({ row }: { row: TimelineRowOf<"message"> }) {
  const ctx = use(TimelineRowCtx);
  const messageText = row.message.text || (row.message.streaming ? "" : "(empty response)");

  return (
    <>
      <div className="relative min-w-0">
        <GenUiScopeContext value={row.message.id}>
          <ChatMarkdown
            text={messageText}
            cwd={ctx.markdownCwd}
            threadRef={ctx.threadRef ?? undefined}
            isStreaming={Boolean(row.message.streaming)}
            skills={ctx.skills}
          />
        </GenUiScopeContext>
        <AssistantChangedFilesSection
          turnSummary={row.assistantTurnDiffSummary}
          routeThreadKey={ctx.routeThreadKey}
          resolvedTheme={ctx.resolvedTheme}
          onOpenTurnDiff={ctx.onOpenTurnDiff}
        />
        {row.showAssistantMeta ? (
          <MessageActionBar
            pinned={<ForkedThreadsMenu promptId={row.message.turnId} />}
          >
            <AssistantCopyButton row={row} />
            <ForkReplyButton promptId={row.message.turnId} />
            {!row.message.streaming && <MessageTime at={row.message.updatedAt} />}
          </MessageActionBar>
        ) : null}
      </div>
    </>
  );
}

function AssistantCopyButton({ row }: { row: TimelineRowOf<"message"> }) {
  const assistantCopyState = resolveAssistantMessageCopyState({
    text: row.message.text ?? null,
    showCopyButton: row.showAssistantCopyButton,
    streaming: row.assistantCopyStreaming,
  });

  if (!assistantCopyState.visible) {
    return null;
  }

  return <MessageCopyButton text={assistantCopyState.text ?? ""} variant="ghost" />;
}

/**
 * A reply's actions — copy, branch, its time — in a row under it. The row
 * keeps its height so hovering never moves the transcript; the actions show
 * on hover, and `pinned` (a branch switcher, a branch count) always shows.
 */
function MessageActionBar({ pinned, children }: { pinned?: ReactNode; children: ReactNode }) {
  return (
    <div className="mt-1 flex h-6 items-center gap-1 text-xs tabular-nums">
      {pinned}
      <div className="flex items-center gap-0.5 opacity-0 transition-opacity duration-200 focus-within:opacity-100 group-hover/assistant:opacity-100">
        {children}
      </div>
    </div>
  );
}

/** Subscribes directly to the UI state store for expand/collapse state,
 *  so toggling re-renders only this component — not the entire list. */
const AssistantChangedFilesSection = memo(function AssistantChangedFilesSection({
  turnSummary,
  routeThreadKey,
  resolvedTheme,
  onOpenTurnDiff,
}: {
  turnSummary: TurnDiffSummary | undefined;
  routeThreadKey: string;
  resolvedTheme: "light" | "dark";
  onOpenTurnDiff: (turnId: TurnId, filePath?: string) => void;
}) {
  if (!turnSummary) return null;
  const checkpointFiles = turnSummary.files;
  if (checkpointFiles.length === 0) return null;

  return (
    <AssistantChangedFilesSectionInner
      turnSummary={turnSummary}
      checkpointFiles={checkpointFiles}
      routeThreadKey={routeThreadKey}
      resolvedTheme={resolvedTheme}
      onOpenTurnDiff={onOpenTurnDiff}
    />
  );
});

/** Inner component that only mounts when there are actual changed files,
 *  so the store subscription is unconditional (no hooks after early return). */
function AssistantChangedFilesSectionInner({
  turnSummary,
  checkpointFiles,
  routeThreadKey,
  resolvedTheme,
  onOpenTurnDiff,
}: {
  turnSummary: TurnDiffSummary;
  checkpointFiles: TurnDiffSummary["files"];
  routeThreadKey: string;
  resolvedTheme: "light" | "dark";
  onOpenTurnDiff: (turnId: TurnId, filePath?: string) => void;
}) {
  const activity = use(TimelineRowActivityCtx);
  const isLatestTurn = activity.latestTurnId === turnSummary.turnId;
  const persistedExpanded = useUiStateStore(
    (store) => store.threadChangedFilesExpandedById[routeThreadKey]?.[turnSummary.turnId],
  );
  const setExpanded = useUiStateStore((store) => store.setThreadChangedFilesExpanded);
  const [autoExpanded] = useState(() =>
    shouldAutoExpandChangedFiles(checkpointFiles, isLatestTurn),
  );
  const [allDirectoriesExpanded, setAllDirectoriesExpanded] = useState(autoExpanded);
  const expanded = persistedExpanded ?? (isLatestTurn && autoExpanded);

  return (
    <ChangedFilesCard
      turnId={turnSummary.turnId}
      files={checkpointFiles}
      expanded={expanded}
      showCompactPreview={isLatestTurn}
      allDirectoriesExpanded={allDirectoriesExpanded}
      resolvedTheme={resolvedTheme}
      onExpandedChange={(nextExpanded) =>
        setExpanded(routeThreadKey, turnSummary.turnId, nextExpanded)
      }
      onToggleAllDirectories={() => setAllDirectoriesExpanded((current) => !current)}
      onOpenTurnDiff={onOpenTurnDiff}
    />
  );
}
