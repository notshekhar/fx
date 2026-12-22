import { isAtomCommandInterrupted, squashAtomCommandFailure } from "@loop/runtime/state/runtime";
import { stackedThreadToast, toastManager } from "../ui/toast";

export function showErrorToast(title: string, error: unknown) {
  toastManager.add(
    stackedThreadToast({
      type: "error",
      title,
      description: error instanceof Error ? error.message : "An error occurred.",
    }),
  );
}

type CommandFailure = Extract<
  Parameters<typeof isAtomCommandInterrupted>[0],
  { readonly _tag: "Failure" }
>;

/** Says why a command failed; an interrupted one was stopped on purpose and stays quiet. */
export function showCommandFailure(title: string, failure: CommandFailure) {
  if (isAtomCommandInterrupted(failure)) return;
  showErrorToast(title, squashAtomCommandFailure(failure));
}
