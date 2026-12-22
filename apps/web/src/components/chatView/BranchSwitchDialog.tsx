import {
  AlertDialog,
  AlertDialogPopup,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogClose,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";
import type { ThreadCheckout } from "./useThreadCheckout";
import type { BranchMismatch } from "./useBranchMismatch";

/** Asks before switching branches with uncommitted changes. */
export function BranchSwitchDialog({
  checkout,
  mismatch,
}: {
  checkout: ThreadCheckout;
  mismatch: BranchMismatch;
}) {
  const { localCheckoutBranchMismatch } = checkout;
  const { branchRestoreConfirmOpen, setBranchRestoreConfirmOpen, handleSwitchCheckoutToThread } =
    mismatch;
  return (
    <AlertDialog open={branchRestoreConfirmOpen} onOpenChange={setBranchRestoreConfirmOpen}>
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Switch to{" "}
            <code className="font-medium">{localCheckoutBranchMismatch?.threadBranch ?? ""}</code>?
          </AlertDialogTitle>
          <AlertDialogDescription>
            You have uncommitted changes. They'll carry over to the other branch, or block the
            switch if they conflict.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="outline" />}>Cancel</AlertDialogClose>
          <Button
            variant="default"
            onClick={() => {
              setBranchRestoreConfirmOpen(false);
              void handleSwitchCheckoutToThread();
            }}
          >
            Switch branch
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
