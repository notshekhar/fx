import type { ProviderOptionDescriptor } from "@loop/contracts";
import {
  applyClaudePromptEffortPrefix,
  buildProviderOptionSelectionsFromDescriptors,
} from "@loop/shared/model";
import { memo } from "react";
import {
  MenuGroup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator as MenuDivider,
} from "../../ui/menu";
import { cn } from "~/lib/utils";
import { Badge } from "../../ui/badge";
import { EffortSlider } from "./EffortSlider";
import {
  type TraitsMenuContentProps,
  type TraitsPersistence,
  useUpdateModelOptions,
} from "./traitPersistence";
import {
  type BooleanDescriptor,
  type SelectDescriptor,
  getDescriptorStringValue,
  getTraitsSectionVisibility,
  keepUntouchedOptions,
  replaceDescriptorCurrentValue,
} from "./traitSelection";

const ULTRATHINK_PROMPT_PREFIX = "Ultrathink:\n";

function DefaultBadge() {
  return (
    <Badge
      variant="outline"
      className="inline-flex h-4 w-fit min-w-0 items-center justify-center gap-0 border-border/70 bg-muted/60 px-1.5 py-0 font-semibold text-[10px] text-muted-foreground leading-none sm:h-4"
    >
      Default
    </Badge>
  );
}

export const TraitsMenuContent = memo(function TraitsMenuContentImpl({
  provider,
  instanceId,
  models,
  model,
  prompt,
  onPromptChange,
  modelOptions,
  allowPromptInjectedEffort = true,
  ...persistence
}: TraitsMenuContentProps & TraitsPersistence) {
  const updateModelOptions = useUpdateModelOptions(persistence, { provider, instanceId, model });
  const {
    descriptors,
    selectDescriptors,
    booleanDescriptors,
    primarySelectDescriptor,
    ultrathinkPromptControlled,
    ultrathinkInBodyText,
    hasAnyControls,
  } = getTraitsSectionVisibility({
    provider,
    models,
    model,
    prompt,
    modelOptions,
    allowPromptInjectedEffort,
  });
  const updateDescriptors = (nextDescriptors: ReadonlyArray<ProviderOptionDescriptor>) => {
    updateModelOptions(
      keepUntouchedOptions(buildProviderOptionSelectionsFromDescriptors(nextDescriptors), modelOptions),
    );
  };

  const handleSelectChange = (descriptor: SelectDescriptor, value: string) => {
    if (!value) return;
    if (descriptor.promptInjectedValues?.includes(value)) {
      const nextPrompt =
        prompt.trim().length === 0
          ? ULTRATHINK_PROMPT_PREFIX
          : applyClaudePromptEffortPrefix(prompt, "ultrathink");
      onPromptChange(nextPrompt);
      return;
    }
    if (ultrathinkInBodyText && descriptor.id === primarySelectDescriptor?.id) return;
    if (ultrathinkPromptControlled && descriptor.id === primarySelectDescriptor?.id) {
      const stripped = prompt.replace(/^Ultrathink:\s*/i, "");
      onPromptChange(stripped);
    }
    updateDescriptors(replaceDescriptorCurrentValue(descriptors, descriptor.id, value));
  };

  if (!hasAnyControls) {
    return null;
  }

  return (
    <>
      {selectDescriptors.map((descriptor, index) => {
        const isPrimary = descriptor.id === primarySelectDescriptor?.id;
        const Trait = isPrimary && descriptor.options.length >= 2 ? EffortTrait : SelectTrait;
        return (
          <Trait
            key={descriptor.id}
            descriptor={descriptor}
            value={
              ultrathinkPromptControlled && isPrimary
                ? "ultrathink"
                : (getDescriptorStringValue(descriptor) ?? "")
            }
            separated={index > 0}
            lockedByPrompt={ultrathinkInBodyText && isPrimary}
            onChange={(value) => handleSelectChange(descriptor, value)}
          />
        );
      })}
      {booleanDescriptors.map((descriptor, index) => (
        <BooleanTrait
          key={descriptor.id}
          descriptor={descriptor}
          separated={index > 0 || selectDescriptors.length > 0}
          onChange={(on) =>
            updateDescriptors(replaceDescriptorCurrentValue(descriptors, descriptor.id, on))
          }
        />
      ))}
    </>
  );
});

interface SelectTraitProps {
  descriptor: SelectDescriptor;
  value: string;
  /** Whether something is above it in the menu. */
  separated: boolean;
  /** "ultrathink" is written in the prompt, so the option cannot be changed here. */
  lockedByPrompt: boolean;
  onChange: (value: string) => void;
}

function UltrathinkNotice({ className }: { className: string }) {
  return (
    <div className={cn(className, "text-muted-foreground/80 text-xs")}>
      Your prompt contains &quot;ultrathink&quot; in the text. Remove it to change this
      option.
    </div>
  );
}

function EffortTrait({ descriptor, value, separated, lockedByPrompt, onChange }: SelectTraitProps) {
  return (
    <div>
      {separated ? <MenuDivider /> : null}
      {lockedByPrompt ? <UltrathinkNotice className="w-60 px-2 pt-1.5" /> : null}
      <EffortSlider
        label={descriptor.label}
        options={descriptor.options}
        value={value}
        disabled={lockedByPrompt}
        onChange={onChange}
      />
    </div>
  );
}

function SelectTrait({ descriptor, value, separated, lockedByPrompt, onChange }: SelectTraitProps) {
  return (
    <div>
      {separated ? <MenuDivider /> : null}
      <MenuGroup>
        <div className="px-2 pt-1.5 pb-1 font-medium text-muted-foreground text-xs">
          {descriptor.label}
        </div>
        {lockedByPrompt ? <UltrathinkNotice className="px-2 pb-1.5" /> : null}
        <MenuRadioGroup value={value} onValueChange={onChange}>
          {descriptor.options.map((option) => (
            <MenuRadioItem
              key={option.id}
              value={option.id}
              hideIndicator
              disabled={lockedByPrompt}
            >
              <span className="flex w-full min-w-0 items-center justify-between gap-3">
                <span className="min-w-0 truncate">
                  {option.label}
                  {option.isDefault ? (
                    <>
                      {" "}
                      <DefaultBadge />
                    </>
                  ) : null}
                </span>
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuGroup>
    </div>
  );
}

function BooleanTrait({
  descriptor,
  separated,
  onChange,
}: {
  descriptor: BooleanDescriptor;
  separated: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <div>
      {separated ? <MenuDivider /> : null}
      <MenuGroup>
        <div className="px-2 py-1.5 font-medium text-muted-foreground text-xs">
          {descriptor.label}
        </div>
        <MenuRadioGroup
          value={descriptor.currentValue === true ? "on" : "off"}
          onValueChange={(value) => onChange(value === "on")}
        >
          {(["on", "off"] as const).map((value) => (
            <MenuRadioItem key={value} value={value} hideIndicator>
              <span className="flex w-full min-w-0 items-center justify-between gap-3">
                <span>{value === "on" ? "On" : "Off"}</span>
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuGroup>
    </div>
  );
}
