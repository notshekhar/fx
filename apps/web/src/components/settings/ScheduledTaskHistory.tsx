/**
 * A task's history: its last runs (each opens its thread), and for a webhook
 * task the recent requests to its URL — t3code's Deliveries.
 */
import { useState } from "react";

import {
  useTaskRuns,
  useWebhookDeliveries,
  type ScheduledTask,
  type WebhookDelivery,
} from "../../loop/automation";
import { formatStamp } from "../automation/fields";
import { useOpenThread } from "../automation/useOpenThread";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Segmented } from "../ui/segmented";
import { RUN_STATUS_LABELS } from "./scheduledTaskForm";

const TRIGGER_LABELS = { scheduled: "Scheduled", manual: "Run now", webhook: "Webhook" } as const;
const OUTCOME_LABELS: Record<string, string> = {
  accepted: "Accepted",
  rejected_signature: "Bad signature",
  disabled: "Task paused",
  rate_limited: "Rate limited",
  filtered: "Filtered",
  dispatch_failed: "Failed to run",
};

export function statusVariant(status: string): "success" | "error" | "info" | "outline" {
  if (status === "succeeded" || status === "accepted") return "success";
  if (status === "failed" || status === "rejected_signature" || status === "dispatch_failed")
    return "error";
  if (status === "running") return "info";
  return "outline";
}

function RunList({
  task,
  onOpenThread,
}: {
  task: ScheduledTask;
  onOpenThread: (threadId: string) => void;
}) {
  const { value: runs } = useTaskRuns(task.id);
  if (!runs) return <p className="text-sm text-muted-foreground">Loading runs…</p>;
  if (runs.length === 0) return <p className="text-sm text-muted-foreground">Never run.</p>;
  return (
    <ul className="divide-y divide-border/60">
      {runs.map((run) => (
        <li className="flex items-center gap-3 py-2 text-[13px]" key={run.id}>
          <Badge variant={statusVariant(run.status)}>{RUN_STATUS_LABELS[run.status]}</Badge>
          <span className="text-muted-foreground">{TRIGGER_LABELS[run.trigger]}</span>
          <span className="min-w-0 flex-1 truncate text-muted-foreground/80">
            {run.error ?? formatStamp(run.startedAt)}
          </span>
          {run.threadId ? (
            <Button size="xs" variant="ghost" onClick={() => onOpenThread(run.threadId!)}>
              Open thread
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function DeliveryBlock({ title, children }: { title: string; children: string }) {
  return (
    <div className="space-y-1">
      <div className="text-xs font-medium text-muted-foreground">{title}</div>
      <pre className="max-h-48 overflow-auto rounded-md bg-muted/50 p-2 font-mono text-[11px] whitespace-pre-wrap break-all">
        {children}
      </pre>
    </div>
  );
}

function DeliveryDetail({ delivery }: { delivery: WebhookDelivery }) {
  return (
    <div className="space-y-2 pb-2">
      {delivery.renderedPrompt ? (
        <DeliveryBlock title="Prompt sent to the agent">{delivery.renderedPrompt}</DeliveryBlock>
      ) : null}
      {delivery.missing.length > 0 ? (
        <p className="text-xs text-warning-foreground">
          No value for {delivery.missing.join(", ")}.
        </p>
      ) : null}
      <DeliveryBlock title="Headers">
        {Object.entries(delivery.headers)
          .map(([name, value]) => `${name}: ${value}`)
          .join("\n")}
      </DeliveryBlock>
      <DeliveryBlock title="Body">{delivery.body || "(empty)"}</DeliveryBlock>
    </div>
  );
}

function DeliveryList({ task }: { task: ScheduledTask }) {
  const { value: deliveries } = useWebhookDeliveries(task.id);
  const [openId, setOpenId] = useState<string | null>(null);
  if (!deliveries) return <p className="text-sm text-muted-foreground">Loading deliveries…</p>;
  if (deliveries.length === 0)
    return <p className="text-sm text-muted-foreground">No requests yet.</p>;
  return (
    <ul className="divide-y divide-border/60">
      {deliveries.map((delivery) => (
        <li key={delivery.id}>
          <button
            type="button"
            className="flex w-full cursor-pointer items-center gap-3 py-2 text-left text-[13px]"
            onClick={() => setOpenId(openId === delivery.id ? null : delivery.id)}
          >
            <Badge variant={statusVariant(delivery.outcome)}>
              {OUTCOME_LABELS[delivery.outcome] ?? delivery.outcome}
            </Badge>
            <span className="font-mono text-xs text-muted-foreground">{delivery.method}</span>
            {delivery.signatureVerified ? (
              <span className="text-xs text-success-foreground">Signature verified</span>
            ) : null}
            <span className="min-w-0 flex-1 truncate text-end text-muted-foreground/80">
              {delivery.error ?? formatStamp(delivery.receivedAt)}
            </span>
          </button>
          {openId === delivery.id ? <DeliveryDetail delivery={delivery} /> : null}
        </li>
      ))}
    </ul>
  );
}

export function ScheduledTaskHistory({
  task,
  onOpenChange,
}: {
  task: ScheduledTask | null;
  onOpenChange: (open: boolean) => void;
}) {
  const [tab, setTab] = useState<"runs" | "deliveries">("runs");
  const openThread = useOpenThread();
  const isWebhook = task?.schedule.type === "webhook";
  return (
    <Dialog open={task !== null} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{task?.title}</DialogTitle>
          <DialogDescription>
            {isWebhook
              ? "Runs, and recent requests to this task's webhook URL."
              : "The task's recent runs."}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel className="space-y-3">
          {isWebhook ? (
            <Segmented
              options={[
                { value: "runs" as const, label: "Runs" },
                { value: "deliveries" as const, label: "Deliveries" },
              ]}
              value={tab}
              onChange={setTab}
            />
          ) : null}
          {task && isWebhook && tab === "deliveries" ? <DeliveryList task={task} /> : null}
          {task && (!isWebhook || tab === "runs") ? (
            <RunList
              task={task}
              onOpenThread={(threadId) => {
                onOpenChange(false);
                openThread(threadId);
              }}
            />
          ) : null}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
