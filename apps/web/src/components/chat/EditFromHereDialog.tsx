/**
 * "Edit from here?" — t3code's rewind prompt: rewind the conversation to
 * before a message and put the message back in the composer, keeping the
 * files as they are or reverting them to the checkpoint too.
 */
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

export interface EditFromHereDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onRewind: (restoreFiles: boolean) => void;
  readonly busy: boolean;
}

export function EditFromHereDialog({ open, onOpenChange, onRewind, busy }: EditFromHereDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>Edit from here?</AlertDialogTitle>
          <AlertDialogDescription>
            Rewind chat to before this message. Your prompt returns to the composer. “Revert files too” also undoes
            your own edits.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
          <Button variant="outline" disabled={busy} onClick={() => onRewind(true)}>
            Revert files too
          </Button>
          <Button variant="default" disabled={busy} onClick={() => onRewind(false)}>
            Revert and keep changes
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
