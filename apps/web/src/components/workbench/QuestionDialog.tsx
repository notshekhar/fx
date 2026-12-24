/** A panel's one confirmation, for what can't be undone or would lose something. */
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

export interface Question {
  readonly title: string;
  readonly body: string;
  /** Shown as code under the body. */
  readonly code?: string;
  readonly action: string;
  readonly onConfirm: () => void;
}

/** `question` outlives `open` so its text doesn't blank while the dialog closes. */
export function QuestionDialog({ open, question, onClose }: { open: boolean; question: Question | null; onClose: () => void }) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onClose()}>
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>{question?.title}</AlertDialogTitle>
          <AlertDialogDescription>{question?.body}</AlertDialogDescription>
          {question?.code ? (
            <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border/60 bg-muted/40 px-3 py-2 text-left font-mono text-[12px] text-foreground/90">
              {question.code}
            </pre>
          ) : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
          <Button
            variant="destructive"
            onClick={() => {
              onClose();
              question?.onConfirm();
            }}
          >
            {question?.action}
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
