/**
 * Which folder on a machine a moved thread works in: the ones that already have
 * threads there, or any other by typing its path.
 */
import { SearchIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { hostOfEnvironment } from "../../loop/machineHost";
import type { OrenProject } from "../../loop/imports";
import { FolderOption } from "../settings/FolderOption";
import { Button } from "../ui/button";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { isTypedPath, machineInText, type MachineOption } from "./machineOptions";
import { projectsOn } from "./machineProjects";
import { reportMoveFailure } from "./useMoveThread";

interface FolderChoice {
  readonly cwd: string;
  readonly note?: string;
  readonly fresh?: boolean;
}

/** The folders under a typed path, read as it is typed. */
function useBrowsedFolders(machine: MachineOption | null, path: string | null): readonly FolderChoice[] {
  const [folders, setFolders] = useState<readonly FolderChoice[]>([]);
  useEffect(() => {
    if (!machine || path === null) {
      setFolders([]);
      return;
    }
    let current = true;
    hostOfEnvironment(machine.environmentId)
      .filesystem()
      ?.browse(path, undefined)
      .then(
        (found) => current && setFolders((found?.entries ?? []).map(({ fullPath }) => ({ cwd: fullPath, fresh: true }))),
        () => current && setFolders([]),
      );
    return () => {
      current = false;
    };
  }, [machine, path]);
  return folders;
}

function useProjectChoices(machine: MachineOption | null): readonly FolderChoice[] | null {
  const [projects, setProjects] = useState<readonly OrenProject[] | null>(null);
  useEffect(() => {
    setProjects(null);
    if (!machine) return;
    let current = true;
    projectsOn(machine).then(
      (found) => current && setProjects(found.toSorted((a, b) => b.updatedAt - a.updatedAt)),
      (error: unknown) => {
        if (!current) return;
        setProjects([]);
        reportMoveFailure(error);
      },
    );
    return () => {
      current = false;
    };
  }, [machine]);
  return useMemo(
    () => projects?.map(({ cwd, count }) => ({ cwd, note: `${count} ${count === 1 ? "thread" : "threads"}` })) ?? null,
    [projects],
  );
}

export function MachineFolderDialog({
  machine,
  onPick,
  onClose,
}: {
  /** Open while set. */
  machine: MachineOption | null;
  onPick: (machine: MachineOption, folder: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    setText("");
    setPicked(null);
  }, [machine]);

  const path = isTypedPath(text) ? text.trim() : null;
  const projects = useProjectChoices(machine);
  const browsed = useBrowsedFolders(machine, path);
  const needle = text.trim().toLowerCase();
  const choices = path === null ? (projects ?? []).filter(({ cwd }) => cwd.toLowerCase().includes(needle)) : browsed;
  const chosen = picked ?? path;

  return (
    <Dialog open={machine !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Which folder on {machine && machineInText(machine)}?</DialogTitle>
          <DialogDescription>The thread works there, with that machine's agents.</DialogDescription>
        </DialogHeader>
        <DialogPanel className="space-y-3">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 z-10 size-3.5 -translate-y-1/2 text-muted-foreground/80" />
            <Input
              autoFocus
              aria-label="Folder"
              className="ps-5"
              placeholder="Find a project, or type a path like ~/code"
              size="sm"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setPicked(null);
              }}
            />
          </div>
          {projects === null && path === null ? (
            <div className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
              <Spinner className="size-3.5" /> Loading projects…
            </div>
          ) : (
            <div role="radiogroup" aria-label="Folder" className="h-72 space-y-0.5 overflow-y-auto">
              {choices.map((choice) => (
                <FolderOption key={choice.cwd} {...choice} picked={choice.cwd === chosen} onPick={() => setPicked(choice.cwd)} />
              ))}
              {choices.length === 0 ? (
                <p className="px-3 py-2 text-[13px] text-muted-foreground">
                  {path !== null
                    ? "No folders there."
                    : `${needle ? "No project like that." : "No projects there yet."} Type a path to use any folder.`}
                </p>
              ) : null}
            </div>
          )}
        </DialogPanel>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!machine || !chosen} onClick={() => machine && chosen && onPick(machine, chosen)}>
            Use this folder
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
