import { useCallback } from "react";
import {
  type ThreadId,
  type ModelSelection,
  RuntimeMode,
  ProviderInteractionMode,
} from "@loop/contracts";
import { type AtomCommandResult, mapAtomCommandResult } from "@loop/runtime/state/runtime";
import { AsyncResult } from "effect/reactivity";
import { resolveThreadMetadataUpdateForNextTurn } from "../ChatView.logic";
import type { ChatViewCommands } from "./threadActions";
import type { ThreadSource } from "./useThreadSource";

/** Saves the model, branch and modes a turn is about to run with. */
export function usePersistThreadSettings({
  commands,
  route,
}: {
  commands: ChatViewCommands;
  route: ThreadSource;
}) {
  const { updateThreadMetadata, setThreadRuntimeMode, setThreadInteractionMode } = commands;
  const { serverThread, environmentId } = route;
  const persistThreadSettingsForNextTurn = useCallback(
    async (input: {
      threadId: ThreadId;
      createdAt: string;
      modelSelection?: ModelSelection;
      branch?: string;
      runtimeMode: RuntimeMode;
      interactionMode: ProviderInteractionMode;
    }): Promise<AtomCommandResult<void, unknown>> => {
      if (!serverThread) {
        return AsyncResult.success(undefined);
      }

      let result: AtomCommandResult<void, unknown> = AsyncResult.success(undefined);
      const metadataUpdate = resolveThreadMetadataUpdateForNextTurn({
        currentModelSelection: serverThread.modelSelection,
        ...(input.modelSelection ? { nextModelSelection: input.modelSelection } : {}),
        currentBranch: serverThread.branch,
        ...(input.branch ? { nextBranch: input.branch } : {}),
      });
      if (metadataUpdate) {
        result = mapAtomCommandResult(
          await updateThreadMetadata({
            environmentId,
            input: {
              threadId: input.threadId,
              ...metadataUpdate,
            },
          }),
          () => undefined,
        );
        if (result._tag === "Failure") {
          return result;
        }
      }

      if (input.runtimeMode !== serverThread.runtimeMode) {
        result = mapAtomCommandResult(
          await setThreadRuntimeMode({
            environmentId,
            input: {
              threadId: input.threadId,
              runtimeMode: input.runtimeMode,
              createdAt: input.createdAt,
            },
          }),
          () => undefined,
        );
        if (result._tag === "Failure") {
          return result;
        }
      }

      if (input.interactionMode !== serverThread.interactionMode) {
        result = mapAtomCommandResult(
          await setThreadInteractionMode({
            environmentId,
            input: {
              threadId: input.threadId,
              interactionMode: input.interactionMode,
              createdAt: input.createdAt,
            },
          }),
          () => undefined,
        );
      }
      return result;
    },
    [
      environmentId,
      serverThread,
      setThreadInteractionMode,
      setThreadRuntimeMode,
      updateThreadMetadata,
    ],
  );
  return { persistThreadSettingsForNextTurn };
}

export type PersistThreadSettings = ReturnType<typeof usePersistThreadSettings>;
