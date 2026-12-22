/**
 * Split terminals: which shells share one terminal tab, side by side or
 * stacked, and which of them has the caret.
 *
 * A terminal tab in the right panel is keyed by its first shell's id (the
 * surface's `resourceId`); a split adds more shells to that tab. Kept apart
 * from the right-panel store, which owns tabs, so a tab never needs to know
 * it is split. Same rules as t3code's terminal groups: up to four panes, one
 * direction per group, and closing the last pane closes the tab.
 */
import { scopedThreadKey } from "@loop/runtime/environment";
import type { ScopedThreadRef } from "@loop/contracts";
import { useMemo } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "~/lib/storage";
import { selectTerminalIds, selectThreadRightPanelState, useRightPanelStore } from "~/rightPanelStore";
import { nextTerminalId } from "~/loop/shared/terminalLabels";

/** t3code's cap: past four, each pane is too small to use. */
export const MAX_TERMINALS_PER_GROUP = 4;

export type SplitDirection = "horizontal" | "vertical";

export interface TerminalGroup {
  /** Every shell in the tab, the tab's own first. */
  readonly terminalIds: readonly string[];
  readonly direction: SplitDirection;
  /** The pane with the caret; where split, close and restart act. */
  readonly activeId: string;
}

/** Thread key → tab terminal id → its group, when split or focused. */
type Groups = Record<string, Record<string, TerminalGroup>>;

interface TerminalGroupsState {
  readonly groups: Groups;
  /** Adds a pane after the active one; null at the cap. Returns the new id. */
  split: (ref: ScopedThreadRef, tabId: string, direction: SplitDirection) => string | null;
  /** Drops a pane. The group stays keyed by the tab id even when that pane is the one that goes. */
  remove: (ref: ScopedThreadRef, tabId: string, terminalId: string) => void;
  setActive: (ref: ScopedThreadRef, tabId: string, terminalId: string) => void;
  /** Forget a closed tab. */
  forget: (ref: ScopedThreadRef, tabId: string) => void;
}

export function groupOf(groups: Groups, ref: ScopedThreadRef, tabId: string): TerminalGroup {
  return groups[scopedThreadKey(ref)]?.[tabId] ?? singlePane(tabId);
}

const singlePane = (tabId: string): TerminalGroup => ({ terminalIds: [tabId], direction: "horizontal", activeId: tabId });

/**
 * The tab's group, for a component. Selects the stored group itself — a
 * selector building a fresh default each call would re-render forever — and
 * makes the single-pane default once per tab.
 */
export function useTerminalGroup(ref: ScopedThreadRef, tabId: string): TerminalGroup {
  const stored = useTerminalGroupsStore((state) => state.groups[scopedThreadKey(ref)]?.[tabId]);
  return useMemo(() => stored ?? singlePane(tabId), [stored, tabId]);
}

/** Every shell id the thread holds — its terminal tabs and their split panes — in tab order. */
export function threadTerminalIds(ref: ScopedThreadRef): string[] {
  const tabs = selectTerminalIds(selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, ref));
  const { groups } = useTerminalGroupsStore.getState();
  return tabs.flatMap((tabId) => groupOf(groups, ref, tabId).terminalIds);
}

export function splitGroup(
  group: TerminalGroup,
  direction: SplitDirection,
  taken: readonly string[],
): TerminalGroup | null {
  if (group.terminalIds.length >= MAX_TERMINALS_PER_GROUP) return null;
  const id = nextTerminalId([...taken, ...group.terminalIds]);
  const at = group.terminalIds.indexOf(group.activeId) + 1;
  const terminalIds = [...group.terminalIds.slice(0, at), id, ...group.terminalIds.slice(at)];
  // A single pane takes the direction asked for; a split group keeps its own,
  // as t3code does — mixing directions would need a tree, not a row.
  return { terminalIds, direction: group.terminalIds.length === 1 ? direction : group.direction, activeId: id };
}

export function removeFromGroup(group: TerminalGroup, terminalId: string): TerminalGroup {
  const index = group.terminalIds.indexOf(terminalId);
  if (index < 0) return group;
  const terminalIds = group.terminalIds.filter((id) => id !== terminalId);
  const activeId =
    group.activeId === terminalId ? (terminalIds[Math.max(0, index - 1)] ?? terminalIds[0]!) : group.activeId;
  return { ...group, terminalIds, activeId };
}

/** The pane `step` away from the active one across a thread's tabs, wrapping. */
export function cycleTerminal(order: readonly string[], current: string | null, step: 1 | -1): string | null {
  if (order.length === 0) return null;
  const index = current === null ? -1 : order.indexOf(current);
  if (index < 0) return order[step === 1 ? 0 : order.length - 1]!;
  return order[(index + step + order.length) % order.length]!;
}

function withGroup(groups: Groups, ref: ScopedThreadRef, tabId: string, group: TerminalGroup | null): Groups {
  const threadKey = scopedThreadKey(ref);
  const { [tabId]: _dropped, ...rest } = groups[threadKey] ?? {};
  const thread = group ? { ...rest, [tabId]: group } : rest;
  return { ...groups, [threadKey]: thread };
}

export const useTerminalGroupsStore = create<TerminalGroupsState>()(
  persist(
    (set, get) => ({
      groups: {},
      split: (ref, tabId, direction) => {
        const next = splitGroup(groupOf(get().groups, ref, tabId), direction, threadTerminalIds(ref));
        if (!next) return null;
        set((state) => ({ groups: withGroup(state.groups, ref, tabId, next) }));
        return next.activeId;
      },
      remove: (ref, tabId, terminalId) =>
        set((state) => ({
          groups: withGroup(state.groups, ref, tabId, removeFromGroup(groupOf(state.groups, ref, tabId), terminalId)),
        })),
      setActive: (ref, tabId, terminalId) => {
        const group = groupOf(get().groups, ref, tabId);
        if (group.activeId === terminalId || !group.terminalIds.includes(terminalId)) return;
        set((state) => ({ groups: withGroup(state.groups, ref, tabId, { ...group, activeId: terminalId }) }));
      },
      forget: (ref, tabId) => set((state) => ({ groups: withGroup(state.groups, ref, tabId, null) })),
    }),
    {
      name: "oren:terminal-groups:v1",
      storage: createJSONStorage(() => resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined)),
      partialize: (state) => ({ groups: state.groups }),
    },
  ),
);
