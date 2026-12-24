/** Where a sign-in of another machine's agent is finished (loop/signInTerminal.ts). */
import { useAtomValue } from "@effect/atom-react";

import { useMachineName } from "../../loop/currentMachine";
import { closeSignInTerminal, type SignInTerminal, useSignInTerminal } from "../../loop/signInTerminal";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { TerminalView } from "../../terminal/TerminalView";
import { Button } from "../ui/button";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPopup, DialogTitle } from "../ui/dialog";
import { reportSettingsError } from "./settingsErrors";

export function SignInTerminalDialog() {
  const signIn = useSignInTerminal((store) => store.open);
  return signIn ? <OpenDialog signIn={signIn} /> : null;
}

function OpenDialog({ signIn }: { signIn: SignInTerminal }) {
  const machine = useMachineName();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const close = () => {
    closeSignInTerminal(signIn).catch((cause: unknown) => reportSettingsError(`Couldn't check ${signIn.agentName}`, cause));
  };
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : close())}>
      <DialogPopup className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Sign in to {signIn.agentName}</DialogTitle>
          <DialogDescription>This terminal runs on {machine}. Follow what it asks, then press Done.</DialogDescription>
        </DialogHeader>
        <div className="mx-6 mb-4 flex h-96 min-h-0 overflow-hidden rounded-lg border border-border/60">
          <TerminalView {...signIn} worktreePath={null} keybindings={keybindings} onExited={close} />
        </div>
        <DialogFooter>
          <Button onClick={close}>Done</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
