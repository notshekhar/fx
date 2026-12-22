/**
 * Before an import: which oren project the conversation goes in. The project
 * of its own folder comes first and is picked; any other oren project can take
 * it instead, and a folder oren has no project for becomes a new one.
 */
import { useEffect, useState } from "react";

import { listProjects, type OrenProject, type ImportableSession } from "../../loop/imports";
import { Button } from "../ui/button";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Spinner } from "../ui/spinner";
import { FolderOption } from "./FolderOption";

interface Choice {
  readonly cwd: string;
  readonly note: string;
  readonly fresh: boolean;
}

/** Its own folder first (an oren project already, or a new one), then every other project, newest first. */
export function choicesFor(session: ImportableSession, projects: readonly OrenProject[]): Choice[] {
  const own = session.project ?? session.cwd;
  const count = (project: OrenProject) => `${project.count} ${project.count === 1 ? "thread" : "threads"}`;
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
  const [projects, setProjects] = useState<readonly OrenProject[] | null>(null);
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
                <FolderOption key={choice.cwd} {...choice} picked={choice.cwd === chosen} onPick={() => setPicked(choice.cwd)} />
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
