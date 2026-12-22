import { useMemo } from "react";
import type { ModelSelection, ProviderInstanceId, ServerProvider } from "@loop/contracts";
import { createModelSelection, normalizeModelSlug } from "@loop/shared/model";
import { useEffectiveComposerModelState } from "../../../composerDraftStore";
import {
  type ModelAttachmentSupport,
  resolveModelAttachmentSupport,
} from "../../../loop/modelAttachments";
import { type AppModelOption, getAppModelOptionsForInstance } from "../../../modelSelection";
import { getComposerPromptInjectionState, getComposerProviderState } from "../composerProviderState";
import type { ChatComposerProps } from "./types";
import type { ComposerDraft } from "./useComposerDraft";
import { useProviderInstance } from "./useProviderInstance";
import { useThreadChoices } from "./useThreadChoices";

/** The agent, model and options the next message goes with. */
export function useComposerModel(props: ChatComposerProps, draft: ComposerDraft) {
  const { activeThreadModelSelection, providerStatuses, settings } = props;
  const { prompt } = draft;
  const instance = useProviderInstance(props, draft.activeProvider);
  const { providerInstanceEntries, selectedInstanceId, selectedProvider, selectedProviderEntry } =
    instance;

  const { modelOptions: composerModelOptions, selectedModel } = useEffectiveComposerModelState({
    threadRef: props.composerDraftTarget,
    providers: providerStatuses,
    selectedProvider,
    selectedInstanceId,
    threadModelSelection: activeThreadModelSelection,
    projectModelSelection: props.activeProjectDefaultModelSelection,
    settings,
  });
  const selectedModelOptions = composerModelOptions?.[selectedInstanceId];
  const choicesThreadId = props.routeKind === "server" ? props.routeThreadRef.threadId : null;
  useThreadChoices({
    choicesThreadId,
    selectedInstanceId,
    selectedModel,
    selectedModelOptions,
    activeThreadModelSelection,
  });

  const selectedProviderStatus = useMemo(
    () => selectedProviderEntry?.snapshot ?? null,
    [selectedProviderEntry],
  );
  const selectedProviderModels = useMemo<ReadonlyArray<ServerProvider["models"][number]>>(
    () => selectedProviderEntry?.models ?? [],
    [selectedProviderEntry],
  );

  const composerPromptInjectionState = useMemo(
    () => getComposerPromptInjectionState(prompt),
    [prompt],
  );
  const composerProviderState = useMemo(
    () =>
      getComposerProviderState({
        provider: selectedProvider,
        model: selectedModel,
        models: selectedProviderModels,
        promptInjectionState: composerPromptInjectionState,
        modelOptions: composerModelOptions?.[selectedInstanceId],
      }),
    [
      composerModelOptions,
      composerPromptInjectionState,
      selectedInstanceId,
      selectedModel,
      selectedProvider,
      selectedProviderModels,
    ],
  );

  const selectedPromptEffort = composerProviderState.promptEffort;
  const selectedModelOptionsForDispatch = composerProviderState.modelOptionsForDispatch;
  const selectedModelSelection = useMemo<ModelSelection>(
    () => createModelSelection(selectedInstanceId, selectedModel, selectedModelOptionsForDispatch),
    [selectedInstanceId, selectedModel, selectedModelOptionsForDispatch],
  );
  // Instance-keyed option list so the picker can show each configured
  // instance (built-in + custom) as a first-class sidebar entry. The
  // options are server-reported models plus that exact instance's
  // configured custom models; selected slugs are not injected into lists.
  const modelOptionsByInstance = useMemo<
    ReadonlyMap<ProviderInstanceId, ReadonlyArray<AppModelOption>>
  >(() => {
    const out = new Map<ProviderInstanceId, ReadonlyArray<AppModelOption>>();
    for (const entry of providerInstanceEntries) {
      out.set(entry.instanceId, getAppModelOptionsForInstance(settings, entry));
    }
    return out;
  }, [providerInstanceEntries, settings]);
  const selectedModelForPicker = useMemo(() => {
    const currentOptions = modelOptionsByInstance.get(selectedInstanceId) ?? [];
    return currentOptions.some((option) => option.slug === selectedModel)
      ? selectedModel
      : (normalizeModelSlug(selectedModel, selectedProvider) ?? selectedModel);
  }, [modelOptionsByInstance, selectedInstanceId, selectedModel, selectedProvider]);
  /**
   * What the model now selected will take as an attachment.
   *
   * `capabilities.attachments` is computed from loop's catalog modalities in
   * `handlers/serverConfig.ts`. A model the snapshot does not describe falls
   * back to the same "no information" answer core uses — images allowed, PDFs
   * not — rather than to "nothing", so a custom endpoint stays usable.
   */
  const attachmentSupport = useMemo<ModelAttachmentSupport>(() => {
    const model = selectedProviderModels.find((candidate) => candidate.slug === selectedModel);
    return model?.capabilities?.attachments ?? resolveModelAttachmentSupport(undefined, undefined);
  }, [selectedModel, selectedProviderModels]);

  return {
    ...instance,
    choicesThreadId,
    selectedModel,
    selectedModelOptions,
    selectedModelForPicker,
    selectedProviderStatus,
    selectedProviderModels,
    composerProviderState,
    selectedPromptEffort,
    selectedModelOptionsForDispatch,
    selectedModelSelection,
    modelOptionsByInstance,
    attachmentSupport,
  };
}

export type ComposerModel = ReturnType<typeof useComposerModel>;
