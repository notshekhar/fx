/** Before importing a thread that is mid-turn: both would edit the same files, unless the copy gets its own. */
import type { MachineThread } from "../../loop/machines";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";

export function ImportRunningDialog({
  thread,
  onImport,
  onClose,
}: {
  /** Open while set. */
  thread: MachineThread | null;
  onImport: (thread: MachineThread, options: { readonly worktree: boolean }) => void;
  onClose: () => void;
}) {
  return (
    <AlertDialog open={thread !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>This thread is still running</AlertDialogTitle>
          <AlertDialogDescription>
            The copy starts from what has been said so far. In the same folder, the two could edit the same files at once.
            A new worktree gives the copy its own, without what isn't committed yet.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
          <Button variant="outline" onClick={() => thread && onImport(thread, { worktree: false })}>
            Same folder
          </Button>
          <Button onClick={() => thread && onImport(thread, { worktree: true })}>New worktree</Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
