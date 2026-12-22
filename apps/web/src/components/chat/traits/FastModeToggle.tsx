import { buildProviderOptionSelectionsFromDescriptors } from "@loop/shared/model";
import { memo } from "react";
import { cn } from "~/lib/utils";
import { ComposerControl, ComposerControlIcon } from "../ComposerControl";
import { ZedBoltFilled, ZedBoltOutlined } from "../../icons/zed";
import {
  type TraitsMenuContentProps,
  type TraitsPersistence,
  useUpdateModelOptions,
} from "./traitPersistence";
import {
  getTraitsSectionVisibility,
  keepUntouchedOptions,
  replaceDescriptorCurrentValue,
} from "./traitSelection";

/**
 * Fast mode as its own footer toggle, beside the context ring (where Delta
 * keeps it): an outlined bolt when off, a filled one when on. It writes the
 * same `fastMode` option the traits menu does, so the two never disagree.
 * Renders nothing for a model without fast mode.
 */
export const FastModeToggle = memo(function FastModeToggle({
  provider,
  instanceId,
  models,
  model,
  prompt,
  modelOptions,
  ...persistence
}: Omit<TraitsMenuContentProps, "onPromptChange" | "triggerVariant" | "triggerClassName"> &
  TraitsPersistence) {
  const updateModelOptions = useUpdateModelOptions(persistence, { provider, instanceId, model });
  const { descriptors, booleanDescriptors } = getTraitsSectionVisibility({
    provider,
    models,
    model,
    prompt,
    modelOptions,
  });
  const fastMode = booleanDescriptors.find((descriptor) => descriptor.id === "fastMode");
  if (!fastMode) return null;
  const on = fastMode.currentValue === true;

  const toggle = () =>
    updateModelOptions(
      keepUntouchedOptions(
        buildProviderOptionSelectionsFromDescriptors(
          replaceDescriptorCurrentValue(descriptors, fastMode.id, !on),
        ),
        modelOptions,
      ),
    );

  return (
    <ComposerControl
      type="button"
      aria-pressed={on}
      aria-label={on ? "Fast mode on" : "Fast mode off"}
      title={on ? "Fast mode on" : "Fast mode off"}
      onClick={toggle}
      className={cn("shrink-0 px-1.5", on && "text-warning hover:text-warning")}
    >
      <ComposerControlIcon icon={on ? ZedBoltFilled : ZedBoltOutlined} opticalSize="large" />
    </ComposerControl>
  );
});
