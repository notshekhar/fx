/**
 * Before an import: which fx project the conversation goes in. The project
 * of its own folder comes first and is picked; any other fx project can take
 * it instead, and a folder fx has no project for becomes a new one.
 */
import { CheckIcon, FolderIcon, FolderPlusIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { cn } from "~/lib/utils";
import { listProjects, type FxProject, type ImportableSession } from "../../loop/imports";
import { Button } from "../ui/button";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Spinner } from "../ui/spinner";
import { folderName, tildePath } from "./folderLabel";

interface Choice {
  readonly cwd: string;
  readonly note: string;
  readonly fresh: boolean;
}

/** Its own folder first (an fx project already, or a new one), then every other project, newest first. */
export function choicesFor(session: ImportableSession, projects: readonly FxProject[]): Choice[] {
  const own = session.project ?? session.cwd;
  const count = (project: FxProject) => `${project.count} ${project.count === 1 ? "thread" : "threads"}`;
  const ownProject = projects.find((project) => project.cwd === own);
  const first: Choice = ownProject
    ? { cwd: own, note: `Where it ran · ${count(ownProject)}`, fresh: false }
    : { cwd: own, note: "Where it ran · new project", fresh: true };
  const others = projects
    .filter((project) => project.cwd !== own)
    .toSorted((a, b) => b.updatedAt - a.updatedAt)
    .map((project) => ({ cwd: project.cwd, note: count(project), fresh: false }));
  return [first, ...others];
}

function ProjectOption({ choice, picked, onPick }: { choice: Choice; picked: boolean; onPick: () => void }) {
  const Icon = choice.fresh ? FolderPlusIcon : FolderIcon;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={picked}
      onClick={onPick}
      className={cn(
        "flex w-full cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-start transition-colors",
        picked ? "border-ring/60 bg-accent" : "border-transparent hover:bg-accent/50",
      )}
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium text-foreground">{folderName(choice.cwd)}</span>
        <span className="block truncate font-mono text-[11.5px] text-muted-foreground/80" title={choice.cwd}>
          {tildePath(choice.cwd)}
        </span>
      </span>
      <span className="shrink-0 text-[11.5px] text-muted-foreground/70">{choice.note}</span>
      <CheckIcon className={cn("size-3.5 shrink-0 text-foreground", picked ? "opacity-100" : "opacity-0")} />
    </button>
  );
}

export function ImportProjectDialog({
  session,
  onImport,
  onClose,
}: {
  /** The conversation being imported; the dialog is open while it is set. */
  session: ImportableSession | null;
  /** Imports into the picked project; the dialog closes once it resolves. */
  onImport: (session: ImportableSession, project: string) => Promise<void>;
  onClose: () => void;
}) {
  const [projects, setProjects] = useState<readonly FxProject[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (!session) return;
    setPicked(null);
    setProjects(null);
    listProjects().then(setProjects, () => setProjects([]));
  }, [session]);

  const choices = session && projects ? choicesFor(session, projects) : [];
  const chosen = picked ?? choices[0]?.cwd ?? null;

  const confirm = async () => {
    if (!session || !chosen) return;
    setImporting(true);
    try {
      await onImport(session, chosen);
      onClose();
    } finally {
      setImporting(false);
    }
  };

  return (
    <Dialog open={session !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Import into which project?</DialogTitle>
          <DialogDescription className="truncate">{session?.title || "Untitled conversation"}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          {projects === null ? (
            <div className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
              <Spinner className="size-3.5" /> Loading projects…
            </div>
          ) : (
            <div role="radiogroup" aria-label="Project" className="max-h-80 space-y-0.5 overflow-y-auto">
              {choices.map((choice) => (
                <ProjectOption key={choice.cwd} choice={choice} picked={choice.cwd === chosen} onPick={() => setPicked(choice.cwd)} />
              ))}
            </div>
          )}
        </DialogPanel>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!chosen || importing} onClick={() => void confirm()}>
            {importing ? <Spinner className="size-3.5" /> : null}
            Import
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
