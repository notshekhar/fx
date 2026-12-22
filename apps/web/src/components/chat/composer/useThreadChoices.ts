import { useEffect } from "react";
import type { ModelSelection, ProviderInstanceId, ThreadId } from "@loop/contracts";
import { rememberModelSelection } from "~/lib/lastModelSelection";
import { loopSessionIdFor } from "~/loop/handlers/dispatch";
import { saveThreadChoices } from "~/loop/handlers/threadChoices";
import { defaultLoopHost } from "~/loop/transport";
import { NO_PROVIDER_MODEL_SELECTION } from "../../../providerInstances";

/**
 * A thread's picks are saved the moment they change, not only when a
 * message goes: oren core keeps them with the thread, so switching away or
 * restarting reopens it as it was left. Only a pick that differs from what
 * the thread already reports is written — opening a thread saves nothing.
 */
export function useThreadChoices({
  choicesThreadId,
  selectedInstanceId,
  selectedModel,
  selectedModelOptions,
  activeThreadModelSelection,
}: {
  choicesThreadId: ThreadId | null;
  selectedInstanceId: ProviderInstanceId;
  selectedModel: string;
  selectedModelOptions: ModelSelection["options"];
  activeThreadModelSelection: ModelSelection | null | undefined;
}): void {
  const threadChoicesKey = JSON.stringify([selectedModel, selectedModelOptions ?? []]);
  const savedChoicesKey = activeThreadModelSelection
    ? JSON.stringify([activeThreadModelSelection.model, activeThreadModelSelection.options ?? []])
    : null;
  const noProviderAvailableForChoices = selectedInstanceId === NO_PROVIDER_MODEL_SELECTION.instanceId;
  // Every pick that differs from what the thread had becomes the default for
  // the next new thread — agent, model and all its options.
  useEffect(() => {
    if (!selectedModel || noProviderAvailableForChoices) return;
    if (savedChoicesKey === threadChoicesKey) return;
    const [model, options] = JSON.parse(threadChoicesKey) as [string, ModelSelection["options"]];
    rememberModelSelection({
      instanceId: selectedInstanceId,
      model,
      ...(options && options.length > 0 ? { options } : {}),
    });
  }, [noProviderAvailableForChoices, savedChoicesKey, selectedInstanceId, selectedModel, threadChoicesKey]);
  useEffect(() => {
    if (!choicesThreadId || !selectedModel?.includes("/")) return;
    if (savedChoicesKey === threadChoicesKey) return;
    const [model, options] = JSON.parse(threadChoicesKey) as [
      string,
      readonly { id: string; value: string | boolean }[],
    ];
    const timer = window.setTimeout(() => {
      void saveThreadChoices(defaultLoopHost, loopSessionIdFor(choicesThreadId), { model, options }).catch(
        () => undefined,
      );
    }, 250);
    return () => window.clearTimeout(timer);
  }, [choicesThreadId, selectedModel, savedChoicesKey, threadChoicesKey]);
}
