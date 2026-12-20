/**
 * Editing a workflow's JSON definition, and starting a run with a payload.
 * Core checks a definition and says plainly what is wrong with it.
 */
import { useEffect, useState } from "react";

import { workflowActions, type Workflow } from "../../loop/automation";
import { Field, FormError } from "../automation/fields";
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
import { Spinner } from "../ui/spinner";
import { Textarea } from "../ui/textarea";
import { EXAMPLE_DEFINITION } from "./workflowView";

function useSubmit(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onDone();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, submit };
}

/** `workflow` edits one; null writes a new one, starting from the example. */
export function WorkflowEditor({
  open,
  workflow,
  onOpenChange,
}: {
  open: boolean;
  workflow: Workflow | null;
  onOpenChange: (open: boolean) => void;
}) {
  const [source, setSource] = useState(EXAMPLE_DEFINITION);
  const { busy, error, setError, submit } = useSubmit(() => onOpenChange(false));
  useEffect(() => {
    if (!open) return;
    setSource(workflow ? `${JSON.stringify(workflow.definition, null, 2)}\n` : EXAMPLE_DEFINITION);
    setError(null);
  }, [open, workflow, setError]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{workflow ? `Edit ${workflow.name}` : "New workflow"}</DialogTitle>
          <DialogDescription>
            Stages run in order. An agent stage runs its prompt in a thread; an approval waits for
            you. Use {"{{payload.x}}"} and {"{{stages.<id>.output}}"} in prompts. A run already
            going keeps the definition it started with.
          </DialogDescription>
        </DialogHeader>
        <DialogPanel className="space-y-3">
          <Textarea
            aria-label="Workflow definition"
            className="font-mono text-xs"
            rows={20}
            spellCheck={false}
            value={source}
            onChange={(event) => setSource(event.target.value)}
          />
          <FormError error={error} />
        </DialogPanel>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={busy}
            onClick={() => void submit(() => workflowActions.save(source, workflow?.id))}
          >
            {busy ? <Spinner className="size-3.5" /> : null}
            Save
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

export function StartRunDialog({
  workflow,
  onOpenChange,
}: {
  workflow: Workflow | null;
  onOpenChange: (open: boolean) => void;
}) {
  const [payload, setPayload] = useState("{}");
  const { busy, error, setError, submit } = useSubmit(() => onOpenChange(false));
  useEffect(() => {
    setPayload("{}");
    setError(null);
  }, [workflow, setError]);
  const start = () => {
    let parsed: unknown;
    try {
      parsed = payload.trim() === "" ? null : (JSON.parse(payload) as unknown);
    } catch {
      setError("The payload must be JSON.");
      return;
    }
    void submit(() => workflowActions.start(workflow!.id, parsed));
  };
  return (
    <Dialog open={workflow !== null} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Start {workflow?.name}</DialogTitle>
          <DialogDescription>The run reads this as {"{{payload}}"}.</DialogDescription>
        </DialogHeader>
        <DialogPanel className="space-y-3">
          <Field label="Payload">
            <Textarea
              aria-label="Payload"
              className="font-mono text-xs"
              rows={6}
              spellCheck={false}
              value={payload}
              onChange={(event) => setPayload(event.target.value)}
            />
          </Field>
          <FormError error={error} />
        </DialogPanel>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={start}>
            {busy ? <Spinner className="size-3.5" /> : null}
            Start run
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
