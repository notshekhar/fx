import { toastManager } from "../../ui/toast";

/** A stash problem worth telling: nothing in it is worth copying. */
export function stashToast(type: "warning" | "error", title: string, description: string): void {
  toastManager.add({ type, title, description, data: { hideCopyButton: true } });
}
