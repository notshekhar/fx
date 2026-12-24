/**
 * Workflows, after t3code's page: **Needs you** (runs waiting on an
 * answer), **All runs**, and **Definitions**. Pick a run to answer its
 * question, read its stages, open its agent threads, resume or cancel it.
 */
import { CopyIcon, PencilIcon, PlayIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import {
  useWorkflows,
  workflowActions,
  type Workflow,
  type WorkflowRun,
} from "../../loop/automation";
import { currentMachineId } from "../../loop/currentMachine";
import { onMachine } from "../../loop/machines";
import { cn } from "../../lib/utils";
import { formatStamp } from "../automation/fields";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Segmented } from "../ui/segmented";
import { Spinner } from "../ui/spinner";
import { StartRunDialog, WorkflowEditor } from "./WorkflowDialogs";
import { WorkflowRunDetail } from "./WorkflowRunDetail";
import { RUN_STATUS_LABELS, needsYou, runStatusVariant } from "./workflowView";

type Tab = "queue" | "runs" | "definitions";

function RunList({
  runs,
  selected,
  empty,
  onSelect,
}: {
  runs: readonly WorkflowRun[];
  selected: string | null;
  empty: string;
  onSelect: (id: string) => void;
}) {
  if (runs.length === 0)
    return <p className="px-2 py-6 text-center text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="space-y-0.5">
      {runs.map((run) => (
        <li key={run.id}>
          <button
            type="button"
            className={cn(
              "flex w-full cursor-pointer flex-col gap-0.5 rounded-lg px-2.5 py-2 text-left hover:bg-muted/50",
              selected === run.id && "bg-muted/70",
            )}
            onClick={() => onSelect(run.id)}
          >
            <span className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
                {run.title}
              </span>
              <Badge variant={runStatusVariant(run.status)}>{RUN_STATUS_LABELS[run.status]}</Badge>
            </span>
            <span className="text-xs text-muted-foreground">
              {run.definition.name} · {formatStamp(run.createdAt)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function DefinitionRow({
  workflow,
  onEdit,
  onStart,
}: {
  workflow: Workflow;
  onEdit: () => void;
  onStart: () => void;
}) {
  const remove = () => {
    if (window.confirm(`Delete "${workflow.name}" and its runs${onMachine(currentMachineId())}?\nTheir threads stay.`))
      void workflowActions.remove(workflow.id);
  };
  const url = workflow.webhook.url;
  return (
    <div className="space-y-1.5 rounded-xl border border-border/60 p-3">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-mono text-sm font-medium text-foreground">
          {workflow.name}
        </span>
        <Button size="xs" onClick={onStart}>
          <PlayIcon className="size-3" />
          Start
        </Button>
        <Button
          aria-label={`Edit ${workflow.name}`}
          size="icon-xs"
          variant="ghost"
          onClick={onEdit}
        >
          <PencilIcon className="size-3.5" />
        </Button>
        <Button
          aria-label={`Delete ${workflow.name}`}
          size="icon-xs"
          variant="ghost"
          onClick={remove}
        >
          <Trash2Icon className="size-3.5" />
        </Button>
      </div>
      {workflow.definition.description ? (
        <p className="text-xs text-muted-foreground">{workflow.definition.description}</p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        {workflow.definition.stages.map((stage) => stage.id).join(" → ")}
      </p>
      <div className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
        {url ? (
          <>
            <code className="min-w-0 truncate font-mono text-[11px]">{url}</code>
            <Button
              aria-label="Copy webhook URL"
              size="icon-xs"
              variant="ghost"
              onClick={() => void navigator.clipboard.writeText(url)}
            >
              <CopyIcon className="size-3" />
            </Button>
          </>
        ) : (
          <span>
            Turn on the webhook listener in Settings → Scheduled tasks to start runs from a webhook.
          </span>
        )}
      </div>
    </div>
  );
}

function Definitions({ workflows }: { workflows: readonly Workflow[] }) {
  const [editing, setEditing] = useState<{ workflow: Workflow | null } | null>(null);
  const [starting, setStarting] = useState<Workflow | null>(null);
  return (
    <div className="space-y-3">
      <Button size="sm" variant="outline" onClick={() => setEditing({ workflow: null })}>
        <PlusIcon className="size-3.5" />
        New workflow
      </Button>
      {workflows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No workflows yet. A workflow chains agent stages and approvals into one run that survives
          restarts.
        </p>
      ) : null}
      {workflows.map((workflow) => (
        <DefinitionRow
          key={workflow.id}
          workflow={workflow}
          onEdit={() => setEditing({ workflow })}
          onStart={() => setStarting(workflow)}
        />
      ))}
      <WorkflowEditor
        open={editing !== null}
        workflow={editing?.workflow ?? null}
        onOpenChange={(open) => !open && setEditing(null)}
      />
      <StartRunDialog workflow={starting} onOpenChange={(open) => !open && setStarting(null)} />
    </div>
  );
}

const TABS: ReadonlyArray<{ value: Tab; label: string }> = [
  { value: "queue", label: "Needs you" },
  { value: "runs", label: "All runs" },
  { value: "definitions", label: "Definitions" },
];

export function WorkflowsPage() {
  const { value, error } = useWorkflows();
  const [tab, setTab] = useState<Tab>("queue");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  if (error)
    return <p className="p-6 text-sm text-destructive">Could not load workflows: {error}</p>;
  if (!value) {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
        <Spinner className="size-3.5" /> Loading workflows…
      </div>
    );
  }
  const queue = needsYou(value.runs);
  const listed = tab === "queue" ? queue : value.runs;
  // In Needs you, answering moves on to the next question.
  const selected =
    value.runs.find(
      (run) => run.id === selectedId && (tab !== "queue" || run.status === "waiting"),
    ) ?? (tab === "queue" ? queue[0] : undefined);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden p-4 sm:p-6">
      <div className="w-full max-w-sm">
        <Segmented
          options={TABS.map((option) =>
            option.value === "queue"
              ? { ...option, label: `Needs you${queue.length ? ` (${queue.length})` : ""}` }
              : option,
          )}
          value={tab}
          onChange={setTab}
        />
      </div>
      {tab === "definitions" ? (
        <div className="min-h-0 max-w-3xl flex-1 overflow-y-auto">
          <Definitions workflows={value.workflows} />
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 gap-6 md:grid-cols-[18rem_minmax(0,1fr)]">
          <div className="min-h-0 overflow-y-auto">
            <RunList
              runs={listed}
              selected={selected?.id ?? null}
              empty={tab === "queue" ? "Nothing needs you." : "No runs yet."}
              onSelect={setSelectedId}
            />
          </div>
          <div className="min-h-0 overflow-y-auto">
            {selected ? (
              <WorkflowRunDetail run={selected} />
            ) : (
              <p className="text-sm text-muted-foreground">Pick a run to see its stages.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
