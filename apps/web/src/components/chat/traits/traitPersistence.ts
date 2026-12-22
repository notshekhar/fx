import type {
  ProviderDriverKind,
  ProviderInstanceId,
  ScopedThreadRef,
  ServerProviderModel,
} from "@loop/contracts";
import { useCallback } from "react";
import type { VariantProps } from "class-variance-authority";
import { buttonVariants } from "../../ui/button";
import { useComposerDraftStore, DraftId } from "../../../composerDraftStore";
import type { ProviderOptions } from "./traitSelection";

export type TraitsPersistence =
  | {
      threadRef?: ScopedThreadRef;
      draftId?: DraftId;
      onModelOptionsChange?: never;
    }
  | {
      threadRef?: undefined;
      onModelOptionsChange: (nextOptions: ProviderOptions | undefined) => void;
    };

export interface TraitsMenuContentProps {
  provider: ProviderDriverKind;
  instanceId?: ProviderInstanceId;
  models: ReadonlyArray<ServerProviderModel>;
  model: string | null | undefined;
  prompt: string;
  onPromptChange: (prompt: string) => void;
  modelOptions?: ProviderOptions | null | undefined;
  allowPromptInjectedEffort?: boolean;
  triggerVariant?: VariantProps<typeof buttonVariants>["variant"];
  triggerClassName?: string;
}

/** Saves the options a picker chose: to its owner when it has one, else to the thread's draft. */
export function useUpdateModelOptions(
  persistence: TraitsPersistence,
  {
    provider,
    instanceId,
    model,
  }: Pick<TraitsMenuContentProps, "provider" | "model"> & {
    instanceId: ProviderInstanceId | undefined;
  },
) {
  const setProviderModelOptions = useComposerDraftStore((store) => store.setProviderModelOptions);
  return useCallback(
    (nextOptions: ProviderOptions | undefined) => {
      if ("onModelOptionsChange" in persistence) {
        persistence.onModelOptionsChange(nextOptions);
        return;
      }
      const threadTarget = persistence.threadRef ?? persistence.draftId;
      if (!threadTarget) {
        return;
      }
      setProviderModelOptions(threadTarget, provider, nextOptions, {
        ...(instanceId ? { instanceId } : {}),
        model,
        persistSticky: true,
      });
    },
    [instanceId, model, persistence, provider, setProviderModelOptions],
  );
}
