import { memo, use } from "react";
import {
  loopCompactOf,
  loopHandoffOf,
  loopHookOf,
  loopRecapOf,
  loopTerminalOf,
  loopThinkingOf,
  loopToolOf,
  loopTeamOf,
} from "../../loop/loopEntry";
import { LoopCompactRow } from "../../loop/LoopCompactRow";
import { LoopHandoffRow } from "../../loop/LoopHandoffRow";
import { LoopHookRow } from "../../loop/LoopHookRow";
import { ThreadMailCard } from "../../loop/ThreadMailCard";
import { OrenToolRow, isOrenSurfaceTool } from "../../loop/OrenToolRow";
import { LoopRecapRow } from "../../loop/LoopRecapRow";
import { LoopThinkingRow } from "../../loop/LoopThinkingRow";
import { LoopToolRow } from "../../loop/LoopToolRow";
import type { WorkLogEntry } from "../../../session-logic";
import { TerminalRunRow } from "../../loop/TerminalRunRow";
import { SimpleWorkEntryRow } from "./SimpleWorkEntryRow";
import { TimelineRowCtx } from "./rowContext";

/**
 * One work-log row.
 *
 * loop's own activities carry the whole call in their payload and get the
 * loop-shaped rows — the terminal's grammar, which is what people already read
 * fluently. Everything else (approvals, runtime warnings, anything not from
 * loop's handler) keeps the inherited generic row, so a payload this app did
 * not produce still draws.
 */
export const WorkEntryRow = memo(function WorkEntryRow(props: {
  workEntry: WorkLogEntry;
  workspaceRoot: string | undefined;
}) {
  const { workEntry, workspaceRoot } = props;
  const compact = loopCompactOf(workEntry);
  if (compact) return <LoopCompactRow compact={compact} />;
  const recap = loopRecapOf(workEntry);
  if (recap) return <LoopRecapRow recap={recap} />;
  const hook = loopHookOf(workEntry);
  if (hook) return <LoopHookRow hook={hook} />;
  const handoff = loopHandoffOf(workEntry);
  if (handoff) return <LoopHandoffRow agents={use(TimelineRowCtx).agentsByInstance} handoff={handoff} />;
  const team = loopTeamOf(workEntry);
  if (team) {
    return <ThreadMailCard cwd={workspaceRoot} team={team} threadRef={use(TimelineRowCtx).threadRef} />;
  }
  const terminal = loopTerminalOf(workEntry);
  if (terminal) {
    return <TerminalRunRow cwd={workspaceRoot} run={terminal} threadRef={use(TimelineRowCtx).threadRef} />;
  }
  const thinking = loopThinkingOf(workEntry);
  if (thinking) return <LoopThinkingRow thinking={thinking} />;
  const tool = loopToolOf(workEntry);
  if (tool && isOrenSurfaceTool(tool.name)) {
    return <OrenToolRow environmentId={use(TimelineRowCtx).threadRef?.environmentId} tool={tool} />;
  }
  if (tool) {
    const ctx = use(TimelineRowCtx);
    return (
      <LoopToolRow
        environmentId={ctx.threadRef?.environmentId}
        onImageExpand={ctx.onImageExpand}
        tool={tool}
        workspaceRoot={workspaceRoot}
      />
    );
  }
  return <SimpleWorkEntryRow workEntry={workEntry} workspaceRoot={workspaceRoot} />;
});
