/** Picks a file on the machine oren is showing: the system's own file dialog only sees this computer. */
import { FileIcon, FolderIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { currentHost, useMachineName } from "../../loop/currentMachine";
import { Button } from "../ui/button";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { type FileChoice, fileChoices, splitTypedPath } from "./fileChoices";

/** What is in the folder being typed; null when it can't be read. */
function useFolder(folder: string, open: boolean): readonly FileChoice[] | null {
  const [found, setFound] = useState<readonly FileChoice[] | null>([]);
  useEffect(() => {
    if (!open) return;
    let current = true;
    const show = (choices: readonly FileChoice[] | null) => {
      if (current) setFound(choices);
    };
    const reading = currentHost().filesystem()?.browse(folder, undefined, true) ?? Promise.resolve(null);
    reading.then((answer) => show(answer && fileChoices(answer)), () => show(null));
    return () => {
      current = false;
    };
  }, [folder, open]);
  return found;
}

export function MachineFileDialog({ open, onPick, onClose }: { open: boolean; onPick: (path: string) => void; onClose: () => void }) {
  const machine = useMachineName();
  const [typed, setTyped] = useState("~/");
  const { folder, name } = splitTypedPath(typed);
  const inFolder = useFolder(folder, open);
  const shown = inFolder?.filter((choice) => choice.name.toLowerCase().startsWith(name.toLowerCase())) ?? [];
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Choose a file on {machine}</DialogTitle>
          <DialogDescription>Open folders until you see it, or type where it is.</DialogDescription>
        </DialogHeader>
        <DialogPanel className="space-y-3">
          <Input aria-label="Path" autoFocus className="font-mono" size="sm" value={typed} onChange={(event) => setTyped(event.target.value)} />
          <div className="h-72 space-y-0.5 overflow-y-auto">
            {shown.map((choice) => (
              <ChoiceRow key={choice.path} choice={choice} onOpen={() => (choice.isFolder ? setTyped(`${choice.path}/`) : onPick(choice.path))} />
            ))}
            {shown.length === 0 ? (
              <p className="px-3 py-2 text-[13px] text-muted-foreground">{inFolder === null ? "That folder can't be read." : "Nothing here."}</p>
            ) : null}
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function ChoiceRow({ choice, onOpen }: { choice: FileChoice; onOpen: () => void }) {
  const Icon = choice.isFolder ? FolderIcon : FileIcon;
  return (
    <button
      type="button"
      className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-1.5 text-start text-[13px] text-foreground transition-colors hover:bg-accent/50"
      onClick={onOpen}
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{choice.name}</span>
    </button>
  );
}
