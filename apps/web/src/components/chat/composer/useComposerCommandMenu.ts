import { useEffect, useMemo, useRef } from "react";
import { loopSessionIdFor } from "~/loop/handlers/dispatch";
import { useComposerPathSearch } from "../../../lib/composerPathSearchState";
import type { ComposerCommandItem } from "../ComposerCommandMenu";
import { resolveComposerMenuActiveItemId } from "../composerMenuHighlight";
import { useComposerContextMentions } from "../useComposerContextMentions";
import { commandMenuItems } from "./commandMenuItems";
import type { ChatComposerProps } from "./types";
import type { ComposerInputState } from "./useComposerInputState";
import type { ComposerModel } from "./useComposerModel";

/** The menu the prompt's current trigger opens: its rows, and the lit one. */
export function useComposerCommandMenu(
  props: Pick<ChatComposerProps, "activeThreadId" | "environmentId" | "gitCwd" | "providerStatuses">,
  model: ComposerModel,
  input: ComposerInputState,
) {
  const { activeThreadId, environmentId, gitCwd, providerStatuses } = props;
  const { selectedProvider, selectedProviderStatus } = model;
  const { composerTrigger, composerHighlightedItemId, composerHighlightedSearchKey } = input;

  const composerTriggerKind = composerTrigger?.kind ?? null;
  const pathTriggerQuery = composerTrigger?.kind === "path" ? composerTrigger.query : "";
  const isPathTrigger = composerTriggerKind === "path";
  const workspaceEntries = useComposerPathSearch({
    environmentId,
    cwd: isPathTrigger ? gitCwd : null,
    query: isPathTrigger ? pathTriggerQuery : null,
  });
  const contextMentions = useComposerContextMentions({
    trigger: composerTrigger,
    cwd: gitCwd,
    environmentId,
    providers: providerStatuses,
    currentSessionId: activeThreadId ? loopSessionIdFor(activeThreadId) : null,
  });

  const composerMenuItems = useMemo(
    () =>
      commandMenuItems({
        trigger: composerTrigger,
        contextMentions: contextMentions.items,
        pathEntries: workspaceEntries.entries,
        provider: selectedProvider,
        providerStatus: selectedProviderStatus,
      }),
    [
      composerTrigger,
      contextMentions.items,
      selectedProvider,
      selectedProviderStatus,
      workspaceEntries.entries,
    ],
  );

  const composerMenuOpen = Boolean(composerTrigger);
  const composerMenuSearchKey = composerTrigger
    ? `${composerTrigger.kind}:${composerTrigger.query.trim().toLowerCase()}`
    : null;
  const activeComposerMenuItem = useMemo(() => {
    const activeItemId = resolveComposerMenuActiveItemId({
      items: composerMenuItems,
      highlightedItemId: composerHighlightedItemId,
      currentSearchKey: composerMenuSearchKey,
      highlightedSearchKey: composerHighlightedSearchKey,
    });
    return composerMenuItems.find((item) => item.id === activeItemId) ?? null;
  }, [
    composerHighlightedItemId,
    composerHighlightedSearchKey,
    composerMenuItems,
    composerMenuSearchKey,
  ]);

  // The editor's key handler reads the menu as of the last render.
  const composerMenuOpenRef = useRef(false);
  const composerMenuItemsRef = useRef<ComposerCommandItem[]>([]);
  const activeComposerMenuItemRef = useRef<ComposerCommandItem | null>(null);
  composerMenuOpenRef.current = composerMenuOpen;
  composerMenuItemsRef.current = composerMenuItems;
  activeComposerMenuItemRef.current = activeComposerMenuItem;

  const isComposerMenuLoading =
    (composerTriggerKind === "path" && pathTriggerQuery.length > 0 && workspaceEntries.isPending) ||
    contextMentions.isLoading;
  const composerMenuEmptyState = useMemo(() => {
    if (composerTriggerKind === "skill") {
      return "No skills found. Try / to browse provider commands.";
    }
    if (composerTriggerKind === "pull-request") {
      return "No matching open pull requests.";
    }
    return composerTriggerKind === "path"
      ? "No matching files or folders."
      : "No matching command.";
  }, [composerTriggerKind]);

  return {
    composerTriggerKind,
    composerMenuItems,
    composerMenuOpen,
    composerMenuSearchKey,
    activeComposerMenuItem,
    composerMenuOpenRef,
    composerMenuItemsRef,
    activeComposerMenuItemRef,
    isComposerMenuLoading,
    composerMenuEmptyState,
  };
}

export type ComposerCommandMenuState = ReturnType<typeof useComposerCommandMenu>;

/** Keeps the lit row on one the menu still has, and forgets it when the menu closes. */
export function useMenuHighlightSync(
  menu: ComposerCommandMenuState,
  input: ComposerInputState,
): void {
  const { composerMenuItems, composerMenuOpen, composerMenuSearchKey } = menu;
  const {
    composerHighlightedItemId,
    composerHighlightedSearchKey,
    setComposerHighlightedItemId,
    setComposerHighlightedSearchKey,
  } = input;

  useEffect(() => {
    if (!composerMenuOpen) {
      setComposerHighlightedItemId(null);
      setComposerHighlightedSearchKey(null);
      return;
    }
    const nextActiveItemId = resolveComposerMenuActiveItemId({
      items: composerMenuItems,
      highlightedItemId: composerHighlightedItemId,
      currentSearchKey: composerMenuSearchKey,
      highlightedSearchKey: composerHighlightedSearchKey,
    });
    setComposerHighlightedItemId((existing) =>
      existing === nextActiveItemId ? existing : nextActiveItemId,
    );
    setComposerHighlightedSearchKey((existing) =>
      existing === composerMenuSearchKey ? existing : composerMenuSearchKey,
    );
  }, [
    composerHighlightedItemId,
    composerHighlightedSearchKey,
    composerMenuItems,
    composerMenuOpen,
    composerMenuSearchKey,
    setComposerHighlightedItemId,
    setComposerHighlightedSearchKey,
  ]);
}
