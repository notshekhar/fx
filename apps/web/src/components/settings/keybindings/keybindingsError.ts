import { squashAtomCommandFailure } from "@loop/runtime/state/runtime";
import { toastManager } from "../../ui/toast";

export function showKeybindingsError(
  title: string,
  result: Parameters<typeof squashAtomCommandFailure>[0],
  fallback: string,
) {
  const error = squashAtomCommandFailure(result);
  toastManager.add({
    title,
    description: error instanceof Error ? error.message : fallback,
    type: "error",
  });
}
