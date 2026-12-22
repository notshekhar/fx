/** Opens an oren thread by its core id — a task's run or a workflow stage's agent thread. */
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";

import { clientThreadIdFor } from "../../loop/handlers/dispatch";
import { environmentOfThread } from "../../state/entities";

export function useOpenThread(): (threadId: string) => void {
  const navigate = useNavigate();
  return useCallback(
    (sessionId: string) => {
      const threadId = clientThreadIdFor(sessionId);
      void navigate({
        to: "/$environmentId/$threadId",
        params: { environmentId: environmentOfThread(threadId), threadId },
      });
    },
    [navigate],
  );
}
