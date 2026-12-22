import { toastManager } from "~/components/ui/toast";

export const errorDescription = (error: unknown): string =>
  error instanceof Error ? error.message : "An error occurred.";

export function showPreviewError(title: string, error: unknown) {
  toastManager.add({ type: "error", title, description: errorDescription(error) });
}
