import type { ProviderDriverKind } from "@loop/contracts";
import { memo, useRef, useState } from "react";
import { ZapIcon } from "lucide-react";
import { Menu, MenuPopup, MenuTrigger } from "../ui/menu";
import { cn } from "~/lib/utils";
import { ComposerControl, ComposerControlChevron, ComposerControlIcon } from "./ComposerControl";
import { ZedThinkingMode } from "../icons/zed";
import { TraitsMenuContent } from "./traits/TraitsMenuContent";
import type { TraitsMenuContentProps, TraitsPersistence } from "./traits/traitPersistence";
import { getTraitsSectionVisibility } from "./traits/traitSelection";
import { buildTraitsTriggerDisplay } from "./traits/triggerDisplay";

export { shouldRenderTraitsControls } from "./traits/traitSelection";
export type { TraitsMenuContentProps } from "./traits/traitPersistence";
export { EffortSlider } from "./traits/EffortSlider";
export { TraitsMenuContent } from "./traits/TraitsMenuContent";
export { buildTraitsTriggerDisplay } from "./traits/triggerDisplay";
export { FastModeToggle } from "./traits/FastModeToggle";

/** A menu anchor that stays where the trigger was when the menu opened. */
function usePinnedMenu() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  // Where the trigger was when the menu opened. The trigger resizes as the
  // effort slider changes its label (Low → Xhigh), and a menu anchored to the
  // live trigger would slide sideways under the pointer mid-drag; anchoring
  // to this snapshot keeps the open menu still while the label updates.
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [pinnedAnchor, setPinnedAnchor] = useState<{ getBoundingClientRect: () => DOMRect } | null>(
    null,
  );
  const onOpenChange = (open: boolean) => {
    if (open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setPinnedAnchor({ getBoundingClientRect: () => rect });
    } else if (!open) {
      setPinnedAnchor(null);
    }
    setIsMenuOpen(open);
  };
  return { triggerRef, pinnedAnchor, isMenuOpen, onOpenChange };
}

function FastModeIcon({ provider }: { provider: ProviderDriverKind }) {
  return (
    <>
      <ComposerControlIcon
        icon={ZapIcon}
        className={cn(
          "fill-current opacity-80",
          provider === "claudeAgent" ? "text-[#d97757]" : "text-foreground",
        )}
      />
      <span className="sr-only">Fast mode on</span>
    </>
  );
}

export const TraitsPicker = memo(function TraitsPicker({
  provider,
  instanceId,
  models,
  model,
  prompt,
  onPromptChange,
  modelOptions,
  allowPromptInjectedEffort = true,
  triggerVariant,
  triggerClassName,
  ...persistence
}: TraitsMenuContentProps & TraitsPersistence) {
  const { triggerRef, pinnedAnchor, isMenuOpen, onOpenChange } = usePinnedMenu();
  const { descriptors, primarySelectDescriptor, ultrathinkPromptControlled, hasAnyControls } =
    getTraitsSectionVisibility({
      provider,
      models,
      model,
      prompt,
      modelOptions,
      allowPromptInjectedEffort,
    });
  if (!hasAnyControls) {
    return null;
  }

  const { label: triggerLabel, showFastModeIcon } = buildTraitsTriggerDisplay({
    provider,
    descriptors,
    primarySelectDescriptorId: primarySelectDescriptor?.id ?? null,
    ultrathinkPromptControlled,
  });
  const fastModeIcon = showFastModeIcon ? <FastModeIcon provider={provider} /> : null;

  const isCodexStyle = provider === "codex";

  return (
    <Menu open={isMenuOpen} onOpenChange={onOpenChange}>
      <MenuTrigger
        render={
          <ComposerControl
            ref={triggerRef}
            variant={triggerVariant ?? "ghost"}
            className={cn(
              isCodexStyle
                ? "min-w-0 max-w-40 shrink justify-start overflow-hidden whitespace-nowrap sm:max-w-48"
                : "shrink-0 whitespace-nowrap",
              triggerClassName,
            )}
          />
        }
      >
        {isCodexStyle ? (
          <span className="flex min-w-0 w-full items-center gap-1.5 overflow-hidden">
            {fastModeIcon}
            <span className="min-w-0 truncate">{triggerLabel}</span>
            <ComposerControlChevron />
          </span>
        ) : (
          <>
            {fastModeIcon ?? <ComposerControlIcon icon={ZedThinkingMode} className="text-info" />}
            <span>{triggerLabel}</span>
            <ComposerControlChevron />
          </>
        )}
      </MenuTrigger>
      <MenuPopup align="start" {...(pinnedAnchor ? { anchor: pinnedAnchor } : {})}>
        <TraitsMenuContent
          provider={provider}
          {...(instanceId ? { instanceId } : {})}
          models={models}
          model={model}
          prompt={prompt}
          onPromptChange={onPromptChange}
          modelOptions={modelOptions}
          allowPromptInjectedEffort={allowPromptInjectedEffort}
          {...persistence}
        />
      </MenuPopup>
    </Menu>
  );
});
