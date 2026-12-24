/**
 * Carries out a "Move to…" picked in a thread's menu (moveRequest.ts). The
 * thread goes to the other machine's copy of its project; which folder that is
 * gets asked only when it isn't clear.
 */
import { useEffect, useRef, useState } from "react";

import { useProjects } from "../../state/entities";
import { MachineFolderDialog } from "./MachineFolderDialog";
import { sameProjectFolder } from "./machineOptions";
import { projectsOn } from "./machineProjects";
import { useMoveRequest, type MoveRequest } from "./moveRequest";
import { reportMoveFailure, useMoveThread } from "./useMoveThread";

export function MoveThreadDialog() {
  const request = useMoveRequest((store) => store.request);
  const projects = useProjects();
  const move = useMoveThread();
  const [choosing, setChoosing] = useState<MoveRequest | null>(null);

  const start = async (asked: MoveRequest): Promise<void> => {
    const { thread, to } = asked;
    try {
      // The sidebar's own too: a project just added has no threads yet.
      const added = projects.filter((project) => project.environmentId === to.environmentId);
      const folders = new Set([...added.map(({ workspaceRoot }) => workspaceRoot), ...(await projectsOn(to)).map(({ cwd }) => cwd)]);
      const same = thread.cwd ? sameProjectFolder(thread.cwd, [...folders]) : null;
      if (same) await move(asked, same);
      else setChoosing(asked);
    } catch (error) {
      reportMoveFailure(error);
    }
  };
  const startRef = useRef(start);
  startRef.current = start;

  useEffect(() => {
    if (!request) return;
    useMoveRequest.setState({ request: null });
    void startRef.current(request);
  }, [request]);

  return (
    <MachineFolderDialog
      machine={choosing?.to ?? null}
      onClose={() => setChoosing(null)}
      onPick={(_, folder) => {
        setChoosing(null);
        if (choosing) void move(choosing, folder);
      }}
    />
  );
}
