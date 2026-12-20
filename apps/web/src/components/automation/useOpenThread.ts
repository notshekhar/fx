/** Opens an fx thread by its core id — a task's run or a workflow stage's agent thread. */
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";

import { PRIMARY_LOCAL_ENVIRONMENT_ID } from "../../loop/contracts/ipc";
import { clientThreadIdFor } from "../../loop/handlers/dispatch";

export function useOpenThread(): (threadId: string) => void {
  const navigate = useNavigate();
  return useCallback(
    (threadId: string) =>
      void navigate({
        to: "/$environmentId/$threadId",
        params: {
          environmentId: PRIMARY_LOCAL_ENVIRONMENT_ID,
          threadId: clientThreadIdFor(threadId),
        },
      }),
    [navigate],
  );
}
