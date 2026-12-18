/** How Settings → MCP servers reports a change the core refused. */
import { stackedThreadToast, toastManager } from "../ui/toast";

export function reportMcpError(title: string, cause: unknown) {
  toastManager.add(
    stackedThreadToast({
      type: "error",
      title,
      description: cause instanceof Error ? cause.message : String(cause),
    }),
  );
}
