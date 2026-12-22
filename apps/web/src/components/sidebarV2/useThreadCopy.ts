import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { toastManager } from "../ui/toast";
import { showErrorToast } from "./sidebarToasts";

/** Copies a path or a branch name and says so. */
export function useThreadCopy() {
  const { copyToClipboard: copyPathToClipboard } = useCopyToClipboard<{ path: string }>({
    onCopy: ({ path }) => {
      toastManager.add({
        type: "success",
        title: "Path copied",
        description: path,
      });
    },
    onError: (error) => showErrorToast("Failed to copy path", error),
  });
  const { copyToClipboard: copyBranchToClipboard } = useCopyToClipboard<{ branch: string }>({
    target: "branch name",
    onCopy: ({ branch }) => {
      toastManager.add({
        type: "success",
        title: "Branch copied",
        description: branch,
      });
    },
    onError: (error) => showErrorToast("Failed to copy branch", error),
  });
  return { copyPathToClipboard, copyBranchToClipboard };
}

export type ThreadCopy = ReturnType<typeof useThreadCopy>;
