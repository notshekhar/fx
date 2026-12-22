import { useAtomValue } from "@effect/atom-react";
import { ProviderDriverKind } from "@loop/contracts";
import { DEFAULT_UNIFIED_SETTINGS } from "@loop/contracts/settings";
import { createModelSelection } from "@loop/shared/model";
import * as Equal from "effect/Equal";
import { ProviderModelPicker } from "../../chat/ProviderModelPicker";
import { TraitsPicker } from "../../chat/TraitsPicker";
import { usePrimarySettings, useUpdatePrimarySettings } from "../../../hooks/useSettings";
import {
  getCustomModelOptionsByInstance,
  resolveAppModelSelectionState,
} from "../../../modelSelection";
import {
  applyProviderInstanceSettings,
  deriveProviderInstanceEntries,
  sortProviderInstanceEntries,
} from "../../../providerInstances";
import { primaryServerProvidersAtom } from "../../../state/server";
import { SettingResetButton, SettingsRow } from "../settingsLayout";
import { searchableSetting } from "../settingsSearch";

const DEFAULT_DRIVER_KIND = ProviderDriverKind.make("codex");

/** The chosen model, and what the two pickers need to offer the others. */
function useTextGenerationModel() {
  const settings = usePrimarySettings();
  const serverProviders = useAtomValue(primaryServerProvidersAtom);

  const textGenerationModelSelection = resolveAppModelSelectionState(settings, serverProviders);
  const textGenInstanceId = textGenerationModelSelection.instanceId;
  const textGenModel = textGenerationModelSelection.model;
  const textGenModelOptions = textGenerationModelSelection.options;
  const textGenerationModelInstanceEntries = sortProviderInstanceEntries(
    applyProviderInstanceSettings(deriveProviderInstanceEntries(serverProviders), settings),
  );
  const textGenInstanceEntry = textGenerationModelInstanceEntries.find(
    (entry) => entry.instanceId === textGenInstanceId,
  );
  const textGenProvider: ProviderDriverKind =
    textGenInstanceEntry?.driverKind ?? DEFAULT_DRIVER_KIND;
  const textGenerationModelOptionsByInstance = getCustomModelOptionsByInstance(
    settings,
    serverProviders,
    textGenInstanceId,
    textGenModel,
  );
  return {
    settings,
    serverProviders,
    textGenInstanceId,
    textGenModel,
    textGenModelOptions,
    textGenerationModelInstanceEntries,
    textGenInstanceEntry,
    textGenProvider,
    textGenerationModelOptionsByInstance,
  };
}

function TextGenerationModelPickers() {
  const {
    settings,
    serverProviders,
    textGenInstanceId,
    textGenModel,
    textGenModelOptions,
    textGenerationModelInstanceEntries,
    textGenInstanceEntry,
    textGenProvider,
    textGenerationModelOptionsByInstance,
  } = useTextGenerationModel();
  const updateSettings = useUpdatePrimarySettings();
  const selectModel = (selection: ReturnType<typeof createModelSelection>) => {
    updateSettings({
      textGenerationModelSelection: resolveAppModelSelectionState(
        { ...settings, textGenerationModelSelection: selection },
        serverProviders,
      ),
    });
  };

  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      <ProviderModelPicker
        activeInstanceId={textGenInstanceId}
        model={textGenModel}
        lockedProvider={null}
        instanceEntries={textGenerationModelInstanceEntries}
        modelOptionsByInstance={textGenerationModelOptionsByInstance}
        triggerVariant="outline"
        triggerClassName="min-w-0 max-w-none shrink-0 text-foreground/90 hover:text-foreground"
        onInstanceModelChange={(instanceId, model) =>
          selectModel(createModelSelection(instanceId, model))
        }
      />
      <TraitsPicker
        provider={textGenProvider}
        models={
          // Use the exact instance's models (rather than the
          // first-kind-match) so a custom text-gen instance like
          // `codex_personal` gets its own model list, not the
          // default Codex one.
          textGenInstanceEntry?.models ?? []
        }
        model={textGenModel}
        prompt=""
        onPromptChange={() => {}}
        modelOptions={textGenModelOptions}
        allowPromptInjectedEffort={false}
        triggerVariant="outline"
        triggerClassName="min-w-0 max-w-none shrink-0 text-foreground/90 hover:text-foreground"
        onModelOptionsChange={(nextOptions) =>
          selectModel(createModelSelection(textGenInstanceId, textGenModel, nextOptions))
        }
      />
    </div>
  );
}

export function TextGenerationModelSetting() {
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  const isTextGenerationModelDirty = !Equal.equals(
    settings.textGenerationModelSelection ?? null,
    DEFAULT_UNIFIED_SETTINGS.textGenerationModelSelection ?? null,
  );
  return (
    <SettingsRow
      {...searchableSetting("text-generation-model")}
      description="Default model for generated text like thread titles and source control content. Source control settings can override it with a dedicated source control writer model."
      resetAction={
        isTextGenerationModelDirty ? (
          <SettingResetButton
            label="text generation model"
            onClick={() =>
              updateSettings({
                textGenerationModelSelection:
                  DEFAULT_UNIFIED_SETTINGS.textGenerationModelSelection,
              })
            }
          />
        ) : null
      }
      control={<TextGenerationModelPickers />}
    />
  );
}
