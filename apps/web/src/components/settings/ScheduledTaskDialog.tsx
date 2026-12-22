/** New task / Edit: what runs, where, on which model, where its runs go, and when. */
import { useEffect, useState } from "react";

import {
  scheduledTaskActions,
  useModelChoices,
  type ScheduledTask,
  type SendMode,
  type ThreadMode,
} from "../../loop/automation";
import { listProjects, type OrenProject } from "../../loop/imports";
import { Field, FormError, PickSelect } from "../automation/fields";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Segmented } from "../ui/segmented";
import { Spinner } from "../ui/spinner";
import { Textarea } from "../ui/textarea";
import { ScheduleFields } from "./ScheduleFields";
import {
  SEND_MODE_LABELS,
  THREAD_MODE_LABELS,
  draftFromTask,
  emptyDraft,
  inputFromDraft,
  type TaskDraft,
} from "./scheduledTaskForm";

const DEFAULT_MODEL = "claude-code/default";
const THREAD_MODES = (Object.keys(THREAD_MODE_LABELS) as ThreadMode[]).map((value) => ({
  value,
  label: THREAD_MODE_LABELS[value],
}));
const SEND_MODES = (Object.keys(SEND_MODE_LABELS) as SendMode[]).map((value) => ({
  value,
  label: SEND_MODE_LABELS[value].label,
}));

function useProjects(open: boolean): readonly OrenProject[] {
  const [projects, setProjects] = useState<readonly OrenProject[]>([]);
  useEffect(() => {
    if (open)
      void listProjects()
        .then(setProjects)
        .catch(() => undefined);
  }, [open]);
  return projects;
}

/** `seed` opens a new task from a template; `task` edits one. */
export function ScheduledTaskDialog({
  open,
  task,
  seed,
  timeZone,
  onOpenChange,
}: {
  open: boolean;
  task: ScheduledTask | null;
  seed: Partial<TaskDraft> | null;
  timeZone: string;
  onOpenChange: (open: boolean) => void;
}) {
  const projects = useProjects(open);
  const models = useModelChoices();
  const [draft, setDraft] = useState<TaskDraft>(() =>
    emptyDraft({ cwd: "", model: DEFAULT_MODEL, now: Date.now() }),
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraft(
      task
        ? draftFromTask(task, Date.now())
        : { ...emptyDraft({ cwd: "", model: DEFAULT_MODEL, now: Date.now() }), ...seed },
    );
    setError(null);
  }, [open, task, seed]);

  // A new task lands in the most recent project until one is picked.
  useEffect(() => {
    if (!task && open && draft.cwd === "" && projects[0])
      setDraft((current) => ({ ...current, cwd: projects[0]!.cwd }));
  }, [task, open, draft.cwd, projects]);

  const change = (patch: Partial<TaskDraft>) => setDraft((current) => ({ ...current, ...patch }));

  const save = async () => {
    const result = inputFromDraft(draft, task);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await scheduledTaskActions.save(result.input);
      onOpenChange(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{task ? `Edit ${task.title}` : "New task"}</DialogTitle>
          <DialogDescription>
            Runs a prompt on a schedule, in a project, and shows up in the sidebar as a thread when
            it runs.
          </DialogDescription>
        </DialogHeader>
        <DialogPanel className="space-y-4">
          <Field label="Name">
            <Input
              aria-label="Name"
              autoFocus={!task}
              placeholder="e.g. Check for Sentry issues"
              value={draft.title}
              onChange={(event) => change({ title: event.target.value })}
            />
          </Field>
          <Field label="Project">
            <PickSelect
              label="Project"
              value={draft.cwd}
              options={projects.map((project) => ({ value: project.cwd, label: project.cwd }))}
              onChange={(cwd) => change({ cwd })}
            />
          </Field>
          <Field label="Prompt">
            <Textarea
              aria-label="Prompt"
              placeholder="What should the agent do each time this runs?"
              rows={4}
              value={draft.prompt}
              onChange={(event) => change({ prompt: event.target.value })}
            />
          </Field>
          <Field label="Model">
            <PickSelect
              label="Model"
              value={draft.model}
              options={models.map((model) => ({ value: model.id, label: model.name }))}
              onChange={(model) => change({ model })}
            />
          </Field>
          <Field
            label="Destination"
            hint={
              draft.threadMode === "new_thread"
                ? undefined
                : "The thread is made on the first run. Deleting the thread also deletes this task."
            }
          >
            <PickSelect
              label="Destination"
              value={draft.threadMode}
              options={THREAD_MODES}
              onChange={(threadMode) => change({ threadMode })}
            />
          </Field>
          {draft.threadMode === "continue" ? (
            <Field label="Delivery" hint={SEND_MODE_LABELS[draft.sendMode].description}>
              <Segmented
                options={SEND_MODES}
                value={draft.sendMode}
                onChange={(sendMode) => change({ sendMode })}
              />
            </Field>
          ) : null}
          <ScheduleFields
            draft={draft}
            timeZone={timeZone}
            hasSecret={task?.webhook?.hasSecret === true}
            onChange={change}
          />
          <FormError error={error} />
        </DialogPanel>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={saving} onClick={() => void save()}>
            {saving ? <Spinner className="size-3.5" /> : null}
            {task ? "Save" : "Create task"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
