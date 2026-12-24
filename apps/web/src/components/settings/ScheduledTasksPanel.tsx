/**
 * Settings → Scheduled tasks, after t3code's page: each task with its
 * schedule, next run, last run's status and error, a switch, and Edit / Run
 * now / History / Delete; examples to start from when there are none; and
 * the webhook listener.
 */
import {
  CopyIcon,
  HistoryIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  RefreshCwIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";

import { currentMachineId } from "../../loop/currentMachine";
import { onMachine } from "../../loop/machines";
import { scheduledTaskActions, useScheduledTasks, type ScheduledTask } from "../../loop/automation";
import { useOpenThread } from "../automation/useOpenThread";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { ScheduledTaskDialog } from "./ScheduledTaskDialog";
import { ScheduledTaskHistory, statusVariant } from "./ScheduledTaskHistory";
import {
  RUN_STATUS_LABELS,
  TASK_TEMPLATES,
  scheduleLabel,
  taskTiming,
  type TaskDraft,
} from "./scheduledTaskForm";
import { reportSettingsError } from "./settingsErrors";
import { SettingsPageContainer, SettingsRow, SettingsSection } from "./settingsLayout";
import { WebhookListenerCard } from "./WebhookListenerCard";

function WebhookUrl({ task }: { task: ScheduledTask }) {
  if (!task.webhook) return null;
  if (!task.webhook.url)
    return <span>Turn on the webhook listener below to get this task's URL.</span>;
  const url = task.webhook.url;
  return (
    <span className="flex min-w-0 items-center gap-1">
      <code className="min-w-0 truncate font-mono text-[11px]">{url}</code>
      <Button
        aria-label="Copy webhook URL"
        size="icon-xs"
        variant="ghost"
        onClick={() => void navigator.clipboard.writeText(url)}
      >
        <CopyIcon className="size-3" />
      </Button>
      <Button
        size="xs"
        variant="ghost"
        onClick={() =>
          void scheduledTaskActions
            .rotateWebhookToken(task.id)
            .catch((cause) => reportSettingsError("Couldn't rotate the URL", cause))
        }
      >
        <RefreshCwIcon className="size-3" />
        Rotate
      </Button>
    </span>
  );
}

function TaskStatus({ task }: { task: ScheduledTask }) {
  const openThread = useOpenThread();
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <span>
          {scheduleLabel(task.schedule)} · {taskTiming(task, Date.now())}
        </span>
        {task.lastRunStatus !== "never" ? (
          <Badge variant={statusVariant(task.lastRunStatus)}>
            {RUN_STATUS_LABELS[task.lastRunStatus]}
          </Badge>
        ) : null}
        {task.threadId && task.threadMode !== "new_thread" ? (
          <button
            type="button"
            className="cursor-pointer text-foreground/80 underline-offset-2 hover:underline"
            onClick={() => openThread(task.threadId!)}
          >
            Open thread
          </button>
        ) : null}
        {task.lastRunError ? <span className="text-destructive">{task.lastRunError}</span> : null}
      </div>
      <WebhookUrl task={task} />
    </div>
  );
}

function TaskRow({
  task,
  onEdit,
  onHistory,
}: {
  task: ScheduledTask;
  onEdit: () => void;
  onHistory: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const act = async (action: () => Promise<unknown>, failure: string) => {
    setBusy(true);
    try {
      await action();
    } catch (cause) {
      reportSettingsError(failure, cause);
    } finally {
      setBusy(false);
    }
  };
  const remove = () => {
    if (window.confirm(`Delete "${task.title}"${onMachine(currentMachineId())}?\nThis cannot be undone.`))
      void act(() => scheduledTaskActions.remove(task.id), "Could not delete scheduled task");
  };
  return (
    <SettingsRow
      title={task.title}
      description={<span className="line-clamp-2">{task.prompt}</span>}
      status={<TaskStatus task={task} />}
      control={
        <div className="flex items-center gap-2">
          <Switch
            aria-label={`Enable ${task.title}`}
            checked={task.enabled}
            disabled={busy}
            onCheckedChange={() =>
              void act(
                () => scheduledTaskActions.setEnabled(task.id, !task.enabled),
                "Could not update scheduled task",
              )
            }
          />
          <Menu>
            <MenuTrigger
              render={
                <Button
                  aria-label={`Actions for ${task.title}`}
                  disabled={busy}
                  size="icon-sm"
                  variant="ghost"
                />
              }
            >
              <MoreHorizontalIcon className="size-4" />
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem onClick={onEdit}>
                <PencilIcon />
                Edit
              </MenuItem>
              {task.schedule.type === "webhook" ? null : (
                <MenuItem
                  onClick={() =>
                    void act(
                      () => scheduledTaskActions.runNow(task.id),
                      "Could not run scheduled task",
                    )
                  }
                >
                  <PlayIcon />
                  Run now
                </MenuItem>
              )}
              <MenuItem onClick={onHistory}>
                <HistoryIcon />
                {task.schedule.type === "webhook" ? "Runs and deliveries" : "Runs"}
              </MenuItem>
              <MenuSeparator />
              <MenuItem onClick={remove}>
                <Trash2Icon />
                Delete
              </MenuItem>
            </MenuPopup>
          </Menu>
        </div>
      }
    />
  );
}

function Templates({ onPick }: { onPick: (seed: Partial<TaskDraft>) => void }) {
  return (
    <div className="space-y-2 px-3 pt-2 sm:px-4">
      <div className="text-xs font-medium text-muted-foreground">Start from an example</div>
      <div className="grid gap-2 sm:grid-cols-3">
        {TASK_TEMPLATES.map((template) => (
          <button
            key={template.title}
            type="button"
            className="cursor-pointer rounded-xl border border-border/60 bg-muted/20 p-3 text-left transition-colors hover:bg-muted/50"
            onClick={() =>
              onPick({ title: template.title, prompt: template.prompt, ...template.patch })
            }
          >
            <div className="text-[13px] font-medium text-foreground">{template.title}</div>
            <div className="text-xs text-muted-foreground">{template.description}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

export function ScheduledTasksPanel() {
  const { value, error } = useScheduledTasks();
  const [dialog, setDialog] = useState<{
    task: ScheduledTask | null;
    seed: Partial<TaskDraft> | null;
  } | null>(null);
  const [history, setHistory] = useState<ScheduledTask | null>(null);
  // History follows the live row, so a new run shows while it is open.
  const historyTask = history
    ? (value?.tasks.find((task) => task.id === history.id) ?? history)
    : null;

  return (
    <SettingsPageContainer>
      <SettingsSection
        id="scheduled-tasks"
        title="Scheduled tasks"
        headerAction={
          <Button size="xs" variant="ghost" onClick={() => setDialog({ task: null, seed: null })}>
            <PlusIcon className="size-3.5" />
            New task
          </Button>
        }
      >
        {error ? (
          <p className="px-3 text-[13px] text-destructive sm:px-4">
            Could not load scheduled tasks: {error}
          </p>
        ) : null}
        {!value && !error ? (
          <div className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground sm:px-4">
            <Spinner className="size-3.5" /> Loading scheduled tasks…
          </div>
        ) : null}
        {value && value.tasks.length === 0 ? (
          <>
            <SettingsRow
              title="No scheduled tasks yet"
              description="A task runs a prompt on a schedule, in a project, and shows up in the sidebar as a thread when it runs. It starts at its time as long as oren is running."
            />
            <Templates onPick={(seed) => setDialog({ task: null, seed })} />
          </>
        ) : null}
        {value?.tasks.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            onEdit={() => setDialog({ task, seed: null })}
            onHistory={() => setHistory(task)}
          />
        ))}
      </SettingsSection>
      {value ? (
        <SettingsSection id="webhooks" title="Webhooks">
          <WebhookListenerCard listener={value.webhooks} />
        </SettingsSection>
      ) : null}
      <ScheduledTaskDialog
        open={dialog !== null}
        task={dialog?.task ?? null}
        seed={dialog?.seed ?? null}
        timeZone={value?.timeZone ?? "local time"}
        onOpenChange={(open) => !open && setDialog(null)}
      />
      <ScheduledTaskHistory task={historyTask} onOpenChange={(open) => !open && setHistory(null)} />
    </SettingsPageContainer>
  );
}
