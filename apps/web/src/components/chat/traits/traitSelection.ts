import type {
  ProviderDriverKind,
  ProviderOptionDescriptor,
  ProviderOptionSelection,
  ServerProviderModel,
} from "@loop/contracts";
import {
  getProviderOptionCurrentValue,
  getProviderOptionDescriptors,
  isClaudeUltrathinkPrompt,
} from "@loop/shared/model";
import { getProviderModelCapabilities } from "../../../providerModels";

export type ProviderOptions = ReadonlyArray<ProviderOptionSelection>;

export type SelectDescriptor = Extract<ProviderOptionDescriptor, { type: "select" }>;
export type BooleanDescriptor = Extract<ProviderOptionDescriptor, { type: "boolean" }>;

/**
 * The selections rebuilt from the traits this picker shows, plus every option
 * it hides but must not lose — the agent mode above all. Without the carry-over,
 * changing effort or fast mode dropped "Bypass permissions" and the agent fell
 * back to its default mode.
 */
export function keepUntouchedOptions(
  next: ProviderOptions | undefined,
  current: ProviderOptions | null | undefined,
): ProviderOptions {
  const written = new Set((next ?? []).map((option) => option.id));
  return [...(current ?? []).filter((option) => !written.has(option.id)), ...(next ?? [])];
}

export function replaceDescriptorCurrentValue(
  descriptors: ReadonlyArray<ProviderOptionDescriptor>,
  descriptorId: string,
  currentValue: string | boolean | undefined,
): ReadonlyArray<ProviderOptionDescriptor> {
  return descriptors.map((descriptor) =>
    descriptor.id !== descriptorId
      ? descriptor
      : descriptor.type === "boolean"
        ? {
            ...descriptor,
            ...(typeof currentValue === "boolean" ? { currentValue } : {}),
          }
        : {
            ...descriptor,
            ...(typeof currentValue === "string" ? { currentValue } : {}),
          },
  );
}

export function getDescriptorStringValue(
  descriptor: SelectDescriptor | null,
): string | null {
  if (!descriptor) {
    return null;
  }
  const value = getProviderOptionCurrentValue(descriptor);
  return typeof value === "string" ? value : null;
}

/** Whether "ultrathink" written in the prompt decides the effort, over the saved option. */
function ultrathinkInPrompt(
  primarySelectDescriptor: SelectDescriptor | null,
  prompt: string,
  allowPromptInjectedEffort: boolean,
) {
  // Prompt-controlled effort (e.g. ultrathink in prompt text)
  const ultrathinkPromptControlled =
    allowPromptInjectedEffort &&
    (primarySelectDescriptor?.promptInjectedValues?.length ?? 0) > 0 &&
    isClaudeUltrathinkPrompt(prompt);

  // Check if "ultrathink" appears in the body text (not just our prefix)
  const ultrathinkInBodyText =
    ultrathinkPromptControlled && isClaudeUltrathinkPrompt(prompt.replace(/^Ultrathink:\s*/i, ""));
  return { ultrathinkPromptControlled, ultrathinkInBodyText };
}

export function getTraitsSectionVisibility(input: {
  provider: ProviderDriverKind;
  models: ReadonlyArray<ServerProviderModel>;
  model: string | null | undefined;
  prompt: string;
  modelOptions: ProviderOptions | null | undefined;
  allowPromptInjectedEffort?: boolean;
}) {
  // The `agent` descriptor is loop's, and it exists so the choice SURVIVES
  // dispatch (composerProviderState rebuilds a turn's options from the
  // descriptors, dropping anything undeclared). Its UI is the composer's own
  // AgentPicker, so it is hidden here — otherwise the same choice would appear
  // twice in the footer.
  const descriptors = getProviderOptionDescriptors({
    caps: getProviderModelCapabilities(input.models, input.model, input.provider),
    selections: input.modelOptions,
  }).filter((descriptor) => descriptor.id !== "agent");
  const selectDescriptors = descriptors.filter(
    (descriptor): descriptor is SelectDescriptor => descriptor.type === "select",
  );
  const booleanDescriptors = descriptors.filter(
    (descriptor): descriptor is BooleanDescriptor => descriptor.type === "boolean",
  );
  const primarySelectDescriptor = selectDescriptors[0] ?? null;

  return {
    descriptors,
    selectDescriptors,
    booleanDescriptors,
    primarySelectDescriptor,
    ...ultrathinkInPrompt(
      primarySelectDescriptor,
      input.prompt,
      input.allowPromptInjectedEffort ?? true,
    ),
    hasAnyControls:
      primarySelectDescriptor !== null ||
      booleanDescriptors.some(({ id }) => id === "fastMode" || id === "thinking"),
  };
}

export function shouldRenderTraitsControls(input: {
  provider: ProviderDriverKind;
  models: ReadonlyArray<ServerProviderModel>;
  model: string | null | undefined;
  prompt: string;
  modelOptions: ProviderOptions | null | undefined;
  allowPromptInjectedEffort?: boolean;
}): boolean {
  return getTraitsSectionVisibility(input).hasAnyControls;
}
