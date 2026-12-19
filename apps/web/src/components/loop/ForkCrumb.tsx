/**
 * `Subthread of parent /` or `Branched from parent /` ahead of a child
 * thread's title: the way back to the thread it came from.
 *
 * The sidebar's shell says which thread is the parent and what kind of child
 * this is. A parent older than the sidebar's page is not in the shell, so its
 * title falls back to what `session.branches` reports for a branch.
 */
import type { EnvironmentId, ThreadId } from "@loop/contracts";
import { scopeThreadRef } from "@loop/runtime/environment";
import { BotIcon, WorkflowIcon } from "lucide-react";
import { ZedGitBranch } from "../icons/zed";
import { useMemo } from "react";

import { clientThreadIdFor } from "../../loop/handlers/dispatch";
import type { SessionBranches } from "../../loop/useSessionBranches";
import { useThreadShell } from "../../state/entities";
import { ParentCrumb } from "./ParentCrumb";

const RELATION = {
  subthread: { icon: BotIcon, lead: "Subthread of", hint: "Back to the thread that started this one" },
  branch: { icon: ZedGitBranch, lead: "Branched from", hint: "Back to the thread this was branched from" },
  subagent: { icon: WorkflowIcon, lead: "Subagent of", hint: "Back to the thread whose agent started this one" },
} as const;

function useShell(environmentId: EnvironmentId, threadId: string | null) {
  const ref = useMemo(
    () => (threadId ? scopeThreadRef(environmentId, threadId as ThreadId) : null),
    [environmentId, threadId],
  );
  return useThreadShell(ref);
}

export function ForkCrumb(props: {
  readonly environmentId: EnvironmentId;
  /** loop's id for the open thread; null while it is a draft. */
  readonly loopSessionId: string | null;
  readonly branches: SessionBranches | null;
}) {
  const shell = useShell(props.environmentId, props.loopSessionId ? clientThreadIdFor(props.loopSessionId) : null);
  const forkedFrom = props.branches?.forkedFrom ?? null;
  const parentThreadId =
    shell?.parentThreadId ?? (forkedFrom ? clientThreadIdFor(forkedFrom.sessionId) : null);
  const parent = useShell(props.environmentId, parentThreadId);
  if (!parentThreadId) return null;
  const relation = RELATION[shell?.threadKind ?? "branch"];
  const Icon = relation.icon;
  return (
    <ParentCrumb
      environmentId={props.environmentId}
      threadId={parentThreadId}
      title={parent?.title ?? forkedFrom?.title ?? "parent thread"}
      hint={relation.hint}
      lead={
        <>
          <Icon aria-hidden className="size-3" />
          {relation.lead}
        </>
      }
    />
  );
}
