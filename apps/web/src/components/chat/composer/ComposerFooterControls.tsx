import { useMemo } from "react";
import { CircleAlertIcon } from "lucide-react";
import { loopSessionIdFor } from "~/loop/handlers/dispatch";
import {
  contextWindowFor,
  deriveLatestContextWindowSnapshot,
  formatProviderDisplayName,
} from "../../../lib/contextWindow";
import { getProviderDisplayName } from "../../../providerModels";
import { BackgroundShells } from "../../loop/BackgroundShells";
import { ModeMenuContent, ModePicker, modesOf } from "../../loop/ModePicker";
import { Button } from "../../ui/button";
import { CompactComposerControlsMenu } from "../CompactComposerControlsMenu";
import { renderProviderTraitsMenuContent, renderProviderTraitsPicker } from "../composerProviderState";
import { ContextWindowMeter } from "../ContextWindowMeter";
import { ProviderModelPicker } from "../ProviderModelPicker";
import { FastModeToggle } from "../TraitsPicker";
import { ComposerFooterModeControls } from "./ComposerFooterModeControls";
import type { ComposerParts, ComposerPartsProps } from "./composerParts";

/** Everything about the AI: context used, speed, mode, effort and model. */
export function ComposerFooterControls({ composer }: ComposerPartsProps) {
  const { props, draft, model, footerLayout } = composer;
  const { activeContextWindow, activeThreadProviderDisplayName } = useContextUsage(composer);
  const sessionId = model.choicesThreadId ? loopSessionIdFor(model.choicesThreadId) : null;
  return (
    <div className="-m-1 flex min-w-0 shrink-0 items-center gap-1 overflow-x-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {sessionId ? <BackgroundShells sessionId={sessionId} /> : null}
      <ContextWindowMeter
        usage={activeContextWindow}
        providerDisplayName={activeThreadProviderDisplayName}
        sessionId={sessionId}
        busy={props.phase === "running"}
      />
      <FastModeToggle
        {...modelChoiceOf(composer)}
        models={model.selectedProviderModels}
        prompt={draft.prompt}
      />
      {footerLayout.isComposerFooterCompact ? (
        <CompactModelOptions composer={composer} />
      ) : (
        <ModelOptions composer={composer} />
      )}
      {model.noProviderAvailable ? (
        <Button
          type="button"
          size="xs"
          variant="ghost"
          disabled
          data-chat-provider-unavailable="true"
          className="shrink-0 gap-2 px-2 text-muted-foreground/80 sm:px-3"
        >
          <CircleAlertIcon className="size-4" />
          No provider available
        </Button>
      ) : (
        <ModelPicker composer={composer} />
      )}
    </div>
  );
}

/** The model the options belong to, and the thread or draft a change is saved on. */
function modelChoiceOf({ props, model }: ComposerParts) {
  const { draftId, routeKind, routeThreadRef } = props;
  return {
    provider: model.selectedProvider,
    instanceId: model.selectedInstanceId,
    ...(routeKind === "server" ? { threadRef: routeThreadRef } : {}),
    ...(routeKind === "draft" && draftId ? { draftId } : {}),
    model: model.selectedModel,
    modelOptions: model.selectedModelOptions,
  };
}

function traitsInputOf(composer: ComposerParts) {
  return {
    ...modelChoiceOf(composer),
    models: composer.model.selectedProviderModels,
    prompt: composer.draft.prompt,
    onPromptChange: composer.editing.setPromptFromTraits,
  };
}

/**
 * The selected model's modes, for the Mode picker. Known in the narrow footer
 * too, so its overflow menu knows whether it has a Mode section at all — an
 * ellipsis that opens an empty popup is worse than no ellipsis.
 */
function useSelectedModes({ selectedModel, selectedProviderModels }: ComposerParts["model"]) {
  return useMemo(
    () => modesOf(selectedProviderModels.find((candidate) => candidate.slug === selectedModel)),
    [selectedModel, selectedProviderModels],
  );
}

/** The options side by side, where the footer has room for them. */
function ModelOptions({ composer }: ComposerPartsProps) {
  const { props, model, status } = composer;
  const selectedModes = useSelectedModes(model);
  return (
    <>
      {/* Beside model and effort, because it is the same kind of
          thing: a choice that applies to the next message. */}
      <ModePicker {...modelChoiceOf(composer)} modes={selectedModes} />
      {renderProviderTraitsPicker(traitsInputOf(composer))}
      <ComposerFooterModeControls
        showPlanToggle={status.showPlanSidebarToggle}
        planSidebarLabel={props.planSidebarLabel}
        planSidebarOpen={props.planSidebarOpen}
        onTogglePlanSidebar={props.togglePlanSidebar}
      />
    </>
  );
}

/** The same options behind one menu, for a narrow footer. */
function CompactModelOptions({ composer }: ComposerPartsProps) {
  const { props, model, status } = composer;
  const selectedModes = useSelectedModes(model);
  return (
    <CompactComposerControlsMenu
      activePlan={status.showPlanSidebarToggle}
      planSidebarLabel={props.planSidebarLabel}
      planSidebarOpen={props.planSidebarOpen}
      traitsMenuContent={renderProviderTraitsMenuContent(traitsInputOf(composer))}
      // Rendered here rather than beside the model, because in a
      // compact footer there is no room beside the model. The
      // node is only built when there is a choice to make — the
      // menu decides whether it has any content from that.
      agentMenuContent={
        selectedModes.length >= 2 ? (
          <ModeMenuContent {...modelChoiceOf(composer)} modes={selectedModes} />
        ) : null
      }
      onTogglePlanSidebar={props.togglePlanSidebar}
    />
  );
}

function ModelPicker({ composer }: ComposerPartsProps) {
  const { props, model, footerLayout } = composer;
  const { modelPickerIconClassName } = model.composerProviderState;
  return (
    <ProviderModelPicker
      compact={footerLayout.isComposerFooterCompact}
      activeInstanceId={model.selectedInstanceId}
      model={model.selectedModelForPicker}
      lockedProvider={props.lockedProvider}
      lockedContinuationGroupKey={model.lockedContinuationGroupKey}
      instanceEntries={model.providerInstanceEntries}
      keybindings={props.keybindings}
      modelOptionsByInstance={model.modelOptionsByInstance}
      open={composer.isComposerModelPickerOpen}
      {...(modelPickerIconClassName
        ? { activeProviderIconClassName: modelPickerIconClassName }
        : {})}
      onOpenChange={composer.setIsComposerModelPickerOpen}
      getModelDisabledReason={props.getModelDisabledReason}
      onInstanceModelChange={props.onProviderModelSelect}
    />
  );
}

/** How full the selected agent's context is, and the name of the thread's agent. */
function useContextUsage({ props, model }: ComposerParts) {
  const { activeThreadActivities, activeThreadModelSelection, providerStatuses } = props;
  const { selectedInstanceId } = model;
  const activeContextWindow = useMemo(
    () =>
      contextWindowFor(
        deriveLatestContextWindowSnapshot(activeThreadActivities ?? []),
        selectedInstanceId,
      ),
    [activeThreadActivities, selectedInstanceId],
  );
  const activeThreadProviderDisplayName = useMemo(() => {
    if (!activeThreadModelSelection) return null;
    const entry = providerStatuses.find(
      (p) => p.instanceId === activeThreadModelSelection.instanceId,
    );
    if (entry) {
      return getProviderDisplayName(providerStatuses, entry.driver);
    }
    return formatProviderDisplayName(activeThreadModelSelection.instanceId);
  }, [providerStatuses, activeThreadModelSelection]);
  return { activeContextWindow, activeThreadProviderDisplayName };
}
