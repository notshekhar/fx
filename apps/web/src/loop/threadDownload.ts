/** Saves a thread as Markdown in Downloads (oren core's `session.export`) and says where it went. */
import { toastManager } from "../components/ui/toast";
import { loopCall } from "./transport";

export async function downloadThread(sessionId: string): Promise<void> {
  try {
    const { path } = await loopCall<{ path: string }>("session.export", { sessionId });
    toastManager.add({ type: "success", title: "Thread saved to Downloads", description: fileName(path) });
  } catch (error) {
    toastManager.add({
      type: "error",
      title: "Could not download the thread",
      description: error instanceof Error ? error.message : "An error occurred.",
    });
  }
}

function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}
