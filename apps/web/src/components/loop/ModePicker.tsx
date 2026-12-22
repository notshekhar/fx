/**
 * The agent's mode for the next message: Claude Code's Manual / Accept edits
 * / Plan / Auto / Bypass, Codex's Read-only / Workspace / Full access.
 *
 * The modes are the agent's own, reported with the selected model as its
 * `agent` option descriptor (oren core's catalog, ids `mode:<id>`). The choice
 * rides `modelSelection.options` like reasoning effort does, and `dispatch.ts`
 * sends it as `session.send`'s `agent`, where oren core sets the agent's mode
 * before the prompt.
 *
 * Unlike loop's agent picker, a mode is always sent once chosen — even the
 * agent's default. A mode is session state on the agent's side, so leaving
 * it out after switching to Plan would leave the agent in Plan.
 *
 * TWO surfaces, mirroring `TraitsPicker`/`TraitsMenuContent`: the standalone
 * control for the wide composer footer, and a section of the narrow one's
 * overflow menu, so the control is reachable when the composer is compact.
 */
import type { ProviderInstanceId, ProviderOptionSelection } from "@loop/contracts";
import { SlidersHorizontalIcon } from "lucide-react";
import { memo } from "react";

import { useComposerDraftStore, type DraftId } from "../../composerDraftStore";
import { ComposerControl, ComposerControlChevron, ComposerControlIcon } from "../chat/ComposerControl";
import { Menu, MenuGroup, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../ui/menu";

export interface AgentMode {
  readonly id: string;
  readonly label: string;
  readonly isDefault?: boolean;
}

export interface ModePickerProps {
  readonly provider: string;
  readonly instanceId?: ProviderInstanceId | undefined;
  readonly model: string;
  readonly threadRef?: { readonly environmentId: string; readonly threadId: string } | undefined;
  readonly draftId?: DraftId | undefined;
  readonly modelOptions: readonly ProviderOptionSelection[] | undefined;
  /** The selected model's modes; empty when its agent has none. */
  readonly modes: readonly AgentMode[];
}

/** The selected model's modes, from its `agent` option descriptor. */
export function modesOf(
  model: { readonly capabilities: { readonly optionDescriptors?: readonly unknown[] | undefined } | null } | undefined,
): readonly AgentMode[] {
  const descriptor = (model?.capabilities?.optionDescriptors ?? []).find(
    (candidate) => (candidate as { id?: unknown }).id === "agent",
  ) as { options?: readonly AgentMode[] } | undefined;
  return descriptor?.options ?? [];
}

function useModeSelection({ provider, instanceId, model, threadRef, draftId, modelOptions, modes }: ModePickerProps) {
  const setProviderModelOptions = useComposerDraftStore((store) => store.setProviderModelOptions);
  const chosen = modelOptions?.find((option) => option.id === "agent")?.value;
  const selected =
    modes.find((mode) => mode.id === chosen) ?? modes.find((mode) => mode.isDefault) ?? modes[0];

  const choose = (id: string) => {
    const target = threadRef ?? draftId;
    if (!target) return;
    const rest = (modelOptions ?? []).filter((option) => option.id !== "agent");
    setProviderModelOptions(target as never, provider as never, [...rest, { id: "agent", value: id } as ProviderOptionSelection], {
      ...(instanceId ? { instanceId } : {}),
      model,
      persistSticky: true,
    });
  };

  return { selected, choose };
}

/**
 * `closeOnClick` is explicit because base-ui's `MenuRadioItem` defaults it to
 * false, which left the popup open over the composer after a pick.
 */
function ModeRadioItems({
  modes,
  selectedId,
  choose,
}: {
  readonly modes: readonly AgentMode[];
  readonly selectedId: string | undefined;
  readonly choose: (id: string) => void;
}) {
  return (
    <MenuRadioGroup onValueChange={(value) => choose(String(value))} value={selectedId ?? ""}>
      {modes.map((mode) => (
        <MenuRadioItem closeOnClick key={mode.id} value={mode.id}>
          {mode.label}
        </MenuRadioItem>
      ))}
    </MenuRadioGroup>
  );
}

export const ModePicker = memo(function ModePicker(props: ModePickerProps) {
  const { selected, choose } = useModeSelection(props);
  if (props.modes.length < 2) return null;

  return (
    <Menu>
      <MenuTrigger
        render={
          <ComposerControl
            aria-label={`Mode for the next message: ${selected?.label ?? ""}`}
            className="shrink-0 whitespace-nowrap"
            type="button"
          />
        }
      >
        <ComposerControlIcon icon={SlidersHorizontalIcon} />
        <span className="sr-only sm:not-sr-only">{selected?.label ?? "Mode"}</span>
        <ComposerControlChevron />
      </MenuTrigger>
      <MenuPopup align="start">
        <ModeRadioItems choose={choose} modes={props.modes} selectedId={selected?.id} />
      </MenuPopup>
    </Menu>
  );
});

/** The same choice as a section of the narrow composer's overflow menu; null when there is no choice. */
export const ModeMenuContent = memo(function ModeMenuContent(props: ModePickerProps) {
  const { selected, choose } = useModeSelection(props);
  if (props.modes.length < 2) return null;

  return (
    <MenuGroup>
      <div className="px-2 pt-1.5 pb-1 font-medium text-muted-foreground text-xs">Mode</div>
      <ModeRadioItems choose={choose} modes={props.modes} selectedId={selected?.id} />
    </MenuGroup>
  );
});
