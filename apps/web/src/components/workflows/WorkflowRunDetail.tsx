/**
 * One run: its question (answered right here), its stages with their
 * outputs and agent threads, and Resume / Cancel.
 */
import {
  CheckIcon,
  CircleDashedIcon,
  CircleIcon,
  LoaderIcon,
  PauseIcon,
  XIcon,
} from "lucide-react";
import { useState, type ComponentType } from "react";

import { workflowActions, type StageState, type WorkflowRun } from "../../loop/automation";
import { FormError, formatStamp } from "../automation/fields";
import { useOpenThread } from "../automation/useOpenThread";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import {
  RUN_STATUS_LABELS,
  fillTitle,
  openQuestion,
  runStatusVariant,
  stageRows,
  type StageRow,
} from "./workflowView";

const STAGE_ICONS: Record<StageState["status"], ComponentType<{ className?: string }>> = {
  pending: CircleDashedIcon,
  running: LoaderIcon,
  waiting: PauseIcon,
  done: CheckIcon,
  failed: XIcon,
  skipped: CircleIcon,
};

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

function Question({ run }: { run: WorkflowRun }) {
  const question = openQuestion(run);
  const [reason, setReason] = useState("");
  const action = useAction();
  if (!question) return null;
  return (
    <div className="space-y-3 rounded-xl border border-warning/40 bg-warning/5 p-4">
      <div className="text-sm font-medium text-foreground">{question.title}</div>
      <Input
        aria-label="Reason (optional)"
        placeholder="Reason (optional)"
        size="sm"
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        {question.choices.map((choice, index) => (
          <Button
            key={choice}
            disabled={action.busy}
            size="sm"
            variant={index === 0 ? "default" : "outline"}
            onClick={() =>
              void action.run(() =>
                workflowActions.answer(run.id, choice, reason.trim() || undefined),
              )
            }
          >
            <span className="text-muted-foreground/80">{index + 1}</span> {choice}
          </Button>
        ))}
      </div>
      <FormError error={action.error} />
    </div>
  );
}

function StageItem({ row, run }: { row: StageRow; run: WorkflowRun }) {
  const openThread = useOpenThread();
  const Icon = STAGE_ICONS[row.state.status];
  const { stage, state } = row;
  return (
    <li className="flex gap-3 py-2.5">
      <Icon
        className={`mt-0.5 size-4 shrink-0 ${state.status === "failed" ? "text-destructive" : row.current ? "text-foreground" : "text-muted-foreground"} ${state.status === "running" ? "animate-spin" : ""}`}
      />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center gap-2 text-[13px]">
          <span className="font-medium text-foreground">{stage.id}</span>
          <span className="text-muted-foreground">
            {stage.type === "agent" ? "Agent" : "Approval"}
          </span>
          {state.threadId ? (
            <button
              type="button"
              className="cursor-pointer text-xs text-foreground/80 underline-offset-2 hover:underline"
              onClick={() => openThread(state.threadId!)}
            >
              Open thread
            </button>
          ) : null}
        </div>
        {stage.type === "approval" ? (
          <div className="text-xs text-muted-foreground">{fillTitle(stage.title, run)}</div>
        ) : null}
        {state.answer ? (
          <div className="text-xs text-muted-foreground">
            Answered <span className="text-foreground">{state.answer.choice}</span>
            {state.answer.reason ? ` — ${state.answer.reason}` : ""} ·{" "}
            {formatStamp(state.answer.answeredAt)}
          </div>
        ) : null}
        {state.error ? <div className="text-xs text-destructive">{state.error}</div> : null}
        {state.output ? (
          <details className="text-xs">
            <summary className="cursor-pointer text-muted-foreground">Output</summary>
            <pre className="mt-1 max-h-60 overflow-auto rounded-md bg-muted/50 p-2 font-mono text-[11px] whitespace-pre-wrap">
              {state.output}
            </pre>
          </details>
        ) : null}
      </div>
    </li>
  );
}

export function WorkflowRunDetail({ run }: { run: WorkflowRun }) {
  const action = useAction();
  const active = run.status === "running" || run.status === "waiting" || run.status === "paused";
  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 className="truncate text-lg font-semibold tracking-[-0.02em] text-foreground">
            {run.title}
          </h2>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Badge variant={runStatusVariant(run.status)}>{RUN_STATUS_LABELS[run.status]}</Badge>
            <span>{run.definition.name}</span>
            <span>· {run.trigger === "webhook" ? "Webhook" : "Started by you"}</span>
            <span>· {formatStamp(run.createdAt)}</span>
          </div>
        </div>
        <div className="flex shrink-0 gap-1.5">
          {run.status === "paused" ? (
            <Button
              disabled={action.busy}
              size="sm"
              onClick={() => void action.run(() => workflowActions.resume(run.id))}
            >
              Resume
            </Button>
          ) : null}
          {active ? (
            <Button
              disabled={action.busy}
              size="sm"
              variant="ghost"
              onClick={() => void action.run(() => workflowActions.cancel(run.id))}
            >
              Cancel run
            </Button>
          ) : null}
        </div>
      </div>
      {run.error ? <p className="text-[13px] text-destructive">{run.error}</p> : null}
      <FormError error={action.error} />
      <Question key={`${run.id}:${run.stageIndex}`} run={run} />
      <ol className="divide-y divide-border/60">
        {stageRows(run).map((row) => (
          <StageItem key={row.stage.id} row={row} run={run} />
        ))}
      </ol>
    </div>
  );
}
