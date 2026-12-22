import { squashAtomCommandFailure } from "@loop/runtime/state/runtime";
import { stackedThreadToast, toastManager } from "../ui/toast";

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return "An error occurred.";
}

export function showPaletteError(title: string, description: string) {
  toastManager.add(stackedThreadToast({ type: "error", title, description }));
}

export function showPaletteFailure(
  title: string,
  result: Parameters<typeof squashAtomCommandFailure>[0],
) {
  const error = squashAtomCommandFailure(result);
  showPaletteError(title, error instanceof Error ? error.message : "An error occurred.");
}

export function showEnvironmentUnavailable(
  environment: { readonly label: string } | null | undefined,
) {
  showPaletteError(
    "Environment unavailable",
    `${environment?.label ?? "The selected environment"} is not connected.`,
  );
}
