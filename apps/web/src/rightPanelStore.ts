/**
 * Thread-scoped right-panel surface state.
 *
 * This is intentionally a shallow workspace model: it owns an ordered set of
 * surface descriptors and the active surface, while each feature continues to
 * own its durable resource state. Browser surfaces point at preview tab ids,
 * terminal surfaces point at terminal ids, file surfaces point at workspace
 * paths, and diff/plan/files remain singleton surfaces.
 */
import { scopedThreadKey } from "@loop/runtime/environment";
import type { ScopedThreadRef } from "@loop/contracts";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "./lib/storage";
import type { ArtifactKind } from "./loop/artifacts";
import { nextTerminalId } from "./loop/shared/terminalLabels";

export const RIGHT_PANEL_KINDS = [
  "plan",
  "diff",
  "files",
  "file",
  "preview",
  "terminal",
  "artifacts",
  "artifact",
  "sandbox",
  "device",
  "database",
  "api",
] as const;
export type RightPanelKind = (typeof RIGHT_PANEL_KINDS)[number];

export type RightPanelSurface =
  | { id: `browser:${string}`; kind: "preview"; resourceId: string }
  | { id: "browser:new"; kind: "preview"; resourceId: null }
  /**
   * One shell, as its own tab. `resourceId` is the terminal id the renderer
   * chose (`term-N`); the pty lives in the desktop host under this thread and
   * that id, so the tab can be left and come back to without losing it.
   * `title`: the command a `!cmd` tab was opened for.
   */
  | { id: `terminal:${string}`; kind: "terminal"; resourceId: string; title?: string }
  | { id: "diff"; kind: "diff" }
  | { id: "files"; kind: "files" }
  | {
      id: `file:${string}`;
      kind: "file";
      relativePath: string;
      revealLine: number | null;
      revealRequestId: number;
    }
  | { id: "plan"; kind: "plan" }
  /** The thread's artifacts, as a list. A singleton, like Files. */
  | { id: "artifacts"; kind: "artifacts" }
  /**
   * One artifact, opened beside the thread that made it — one tab each, so
   * opening a second does not lose the first. `resourceId` is the artifact
   * id; the title and kind are what the opener knew, so the tab is named and
   * drawn before the artifact has loaded.
   */
  | {
      id: `artifact:${string}`;
      kind: "artifact";
      resourceId: string;
      title: string;
      artifactKind: ArtifactKind | null;
    }
  /**
   * One Script Sandbox: a JS/TS editor with its own console. `resourceId`
   * keys its script in the sandbox store (sandbox/scriptSandboxStore.ts);
   * `title` is fixed when the tab opens ("Script Sandbox 2").
   */
  | { id: `sandbox:${string}`; kind: "sandbox"; resourceId: string; title: string }
  /**
   * The Device panel: a live iOS Simulator, Android emulator or phone. A
   * singleton; which device it shows is the panel's own choice
   * (loop/devices.ts).
   */
  | { id: "device"; kind: "device" }
  /**
   * The Database panel: tables to browse and SQL to run. A singleton whose
   * tabs are its own, and the same in every thread (database/workspaceStore.ts).
   */
  | { id: "database"; kind: "database" }
  /** The project's API collections (api/workspaceStore.ts). */
  | { id: "api"; kind: "api" };

/** What opening an artifact needs to know about it. */
export interface ArtifactSurfaceTarget {
  readonly id: string;
  readonly title: string;
  readonly kind: ArtifactKind | null;
}

const RIGHT_PANEL_STORAGE_KEY = "loop:right-panel-state:v2";
/**
 * Bumped to 9 so the stale-kind filter below actually runs, to 10 for the
 * sandbox surface's shape check, and to 11 to drop the per-repository diff
 * tabs a non-git folder of repositories used to open.
 *
 * zustand only calls `migrate` when the stored version differs, so a surface
 * whose kind was removed after it was persisted would otherwise survive
 * forever — as an empty tab chip over a blank panel, with no way to close it.
 */
const RIGHT_PANEL_STORAGE_VERSION = 11;

export interface ThreadRightPanelState {
  isOpen: boolean;
  activeSurfaceId: string | null;
  surfaces: RightPanelSurface[];
}

interface RightPanelStoreState {
  byThreadKey: Record<string, ThreadRightPanelState>;
  open: (ref: ScopedThreadRef, kind: SingletonOpenKind) => void;
  openBrowser: (ref: ScopedThreadRef, tabId: string | null) => void;
  openFile: (ref: ScopedThreadRef, relativePath: string, line?: number) => void;
  /**
   * Add a new terminal tab, focused, and return the terminal id it was given.
   * `reserved` are ids already held by split panes, which no tab may reuse.
   */
  openTerminal: (ref: ScopedThreadRef, reserved?: readonly string[]) => string;
  /** Add a tab for a terminal the caller named, without opening the panel or taking its place. */
  addTerminal: (ref: ScopedThreadRef, terminalId: string, title: string) => void;
  /** Show an artifact in its own tab, focusing the tab when it is already open. */
  openArtifact: (ref: ScopedThreadRef, artifact: ArtifactSurfaceTarget) => void;
  /** Add a Script Sandbox tab, focused, under `sandboxId` (its script's key). */
  openSandbox: (ref: ScopedThreadRef, sandboxId: string) => void;
  activateSurface: (ref: ScopedThreadRef, surfaceId: string) => void;
  closeSurface: (ref: ScopedThreadRef, surfaceId: string) => void;
  closeOtherSurfaces: (ref: ScopedThreadRef, surfaceId: string) => void;
  closeSurfacesToRight: (ref: ScopedThreadRef, surfaceId: string) => void;
  closeAllSurfaces: (ref: ScopedThreadRef) => void;
  reconcileBrowserSurfaces: (ref: ScopedThreadRef, tabIds: readonly string[]) => void;
  reconcileFileSurfaces: (ref: ScopedThreadRef, workspaceAvailable: boolean) => void;
  show: (ref: ScopedThreadRef) => void;
  close: (ref: ScopedThreadRef) => void;
  toggleVisibility: (ref: ScopedThreadRef) => void;
  toggle: (ref: ScopedThreadRef, kind: SingletonOpenKind) => void;
  removeThread: (ref: ScopedThreadRef) => void;
}

/** The kinds `open`/`toggle` can show by kind alone, without naming a resource. */
type SingletonOpenKind = Exclude<RightPanelKind, "file" | "artifact" | "terminal" | "sandbox">;

const EMPTY_THREAD_STATE: ThreadRightPanelState = {
  isOpen: false,
  activeSurfaceId: null,
  surfaces: [],
};

const singletonSurface = (kind: Exclude<SingletonOpenKind, "preview">): RightPanelSurface => {
  switch (kind) {
    case "diff":
      return { id: "diff", kind };
    case "files":
      return { id: "files", kind };
    case "plan":
      return { id: "plan", kind };
    case "artifacts":
      return { id: "artifacts", kind };
    case "device":
      return { id: "device", kind };
    case "database":
      return { id: "database", kind };
    case "api":
      return { id: "api", kind };
  }
};

const artifactSurface = (artifact: ArtifactSurfaceTarget): RightPanelSurface => ({
  id: `artifact:${artifact.id}`,
  kind: "artifact",
  resourceId: artifact.id,
  title: artifact.title,
  artifactKind: artifact.kind,
});

const browserSurface = (tabId: string | null): RightPanelSurface =>
  tabId
    ? { id: `browser:${tabId}`, kind: "preview", resourceId: tabId }
    : { id: "browser:new", kind: "preview", resourceId: null };

const terminalSurface = (terminalId: string, title?: string): RightPanelSurface => ({
  id: `terminal:${terminalId}`,
  kind: "terminal",
  resourceId: terminalId,
  ...(title === undefined ? {} : { title }),
});

const SANDBOX_TITLE = "Script Sandbox";

/** The first sandbox is "Script Sandbox"; later ones take the lowest free number. */
function nextSandboxTitle(surfaces: readonly RightPanelSurface[]): string {
  const taken = new Set(surfaces.flatMap((s) => (s.kind === "sandbox" ? [s.title] : [])));
  if (!taken.has(SANDBOX_TITLE)) return SANDBOX_TITLE;
  let n = 2;
  while (taken.has(`${SANDBOX_TITLE} ${n}`)) n += 1;
  return `${SANDBOX_TITLE} ${n}`;
}

/** The terminal ids a thread's tabs hold, in tab order. */
export function selectTerminalIds(state: ThreadRightPanelState): string[] {
  return state.surfaces.flatMap((surface) =>
    surface.kind === "terminal" ? [surface.resourceId] : [],
  );
}

const fileSurface = (
  relativePath: string,
  revealLine: number | null,
  revealRequestId: number,
): RightPanelSurface => ({
  id: `file:${relativePath}`,
  kind: "file",
  relativePath,
  revealLine,
  revealRequestId,
});

const upsertSurface = (
  current: ThreadRightPanelState,
  surface: RightPanelSurface,
  activate = true,
): ThreadRightPanelState => ({
  isOpen: true,
  surfaces: current.surfaces.some((entry) => entry.id === surface.id)
    ? current.surfaces
    : [...current.surfaces, surface],
  activeSurfaceId: activate ? surface.id : current.activeSurfaceId,
});

const updateThread = (
  byThreadKey: Record<string, ThreadRightPanelState>,
  threadKey: string,
  updater: (current: ThreadRightPanelState) => ThreadRightPanelState,
): Record<string, ThreadRightPanelState> => {
  const current = byThreadKey[threadKey] ?? EMPTY_THREAD_STATE;
  const next = updater(current);
  if (!next.isOpen && next.activeSurfaceId === null && next.surfaces.length === 0) {
    if (!(threadKey in byThreadKey)) return byThreadKey;
    const { [threadKey]: _removed, ...rest } = byThreadKey;
    return rest;
  }
  if (next === current) return byThreadKey;
  return { ...byThreadKey, [threadKey]: next };
};

function normalizeRevealLine(line: number | undefined): number | null {
  if (line === undefined || !Number.isFinite(line)) return null;
  return Math.max(1, Math.trunc(line));
}

export function migratePersistedRightPanelState(persistedState: unknown): {
  byThreadKey: Record<string, ThreadRightPanelState>;
} {
  if (!persistedState || typeof persistedState !== "object") {
    return { byThreadKey: {} };
  }
  const byThreadKey =
    "byThreadKey" in persistedState &&
    persistedState.byThreadKey &&
    typeof persistedState.byThreadKey === "object"
      ? Object.fromEntries(
          Object.entries(persistedState.byThreadKey as Record<string, ThreadRightPanelState>).map(
            ([threadKey, threadState]) => {
              const validThreadState =
                threadState && typeof threadState === "object" ? threadState : null;
              const surfaces = Array.isArray(validThreadState?.surfaces)
                ? validThreadState.surfaces.flatMap<RightPanelSurface>((surface) => {
                    /**
                     * A surface whose kind no longer exists is dropped.
                     *
                     * Panel state outlives the build that wrote it, so a kind
                     * that has since been removed comes back on the next load
                     * as a tab nothing knows how to render — the strip shows an
                     * empty chip and the panel goes blank with no way out.
                     */
                    if (!RIGHT_PANEL_KINDS.includes(surface.kind as RightPanelKind)) return [];
                    if (surface.kind === "diff" && surface.id !== "diff") return [];
                    if (surface.kind === "artifact" && typeof surface.resourceId !== "string") {
                      return [];
                    }
                    if (
                      surface.kind === "sandbox" &&
                      (typeof surface.resourceId !== "string" ||
                        typeof surface.title !== "string" ||
                        surface.id !== `sandbox:${surface.resourceId}`)
                    ) {
                      return [];
                    }
                    if (
                      surface.kind === "terminal" &&
                      (typeof surface.resourceId !== "string" ||
                        surface.id !== `terminal:${surface.resourceId}`)
                    ) {
                      return [];
                    }
                    if (surface.kind === "file") {
                      const revealLine =
                        typeof surface.revealLine === "number" &&
                        Number.isFinite(surface.revealLine)
                          ? Math.max(1, Math.trunc(surface.revealLine))
                          : null;
                      const revealRequestId =
                        typeof surface.revealRequestId === "number" &&
                        Number.isSafeInteger(surface.revealRequestId) &&
                        surface.revealRequestId >= 0
                          ? surface.revealRequestId
                          : 0;
                      return [{ ...surface, revealLine, revealRequestId }];
                    }
                    return [surface];
                  })
                : [];
              const activeSurfaceId = surfaces.some(
                (surface) => surface.id === validThreadState?.activeSurfaceId,
              )
                ? (validThreadState?.activeSurfaceId ?? null)
                : null;
              const isOpen =
                typeof validThreadState?.isOpen === "boolean"
                  ? validThreadState.isOpen
                  : activeSurfaceId !== null;
              return [threadKey, { isOpen, surfaces, activeSurfaceId }];
            },
          ),
        )
      : {};
  return { byThreadKey };
}

export const useRightPanelStore = create<RightPanelStoreState>()(
  persist(
    (set, get) => ({
      byThreadKey: {},
      open: (ref, kind) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            if (kind === "preview") {
              const existing = current.surfaces.find((surface) => surface.kind === "preview");
              return upsertSurface(current, existing ?? browserSurface(null));
            }
            return upsertSurface(current, singletonSurface(kind));
          }),
        })),
      openBrowser: (ref, tabId) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            const surface = browserSurface(tabId);
            const withoutPlaceholder = tabId
              ? current.surfaces.filter((entry) => entry.id !== "browser:new")
              : current.surfaces;
            return upsertSurface({ ...current, surfaces: withoutPlaceholder }, surface);
          }),
        })),
      openFile: (ref, relativePath, line) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            const withoutStandaloneExplorer = current.surfaces.filter(
              (surface) => surface.kind !== "files",
            );
            const surfaceId = `file:${relativePath}` as const;
            const existing = withoutStandaloneExplorer.find(
              (surface): surface is Extract<RightPanelSurface, { kind: "file" }> =>
                surface.id === surfaceId && surface.kind === "file",
            );
            const surface = fileSurface(
              relativePath,
              normalizeRevealLine(line),
              (existing?.revealRequestId ?? 0) + 1,
            );
            return {
              isOpen: true,
              activeSurfaceId: surface.id,
              surfaces: existing
                ? withoutStandaloneExplorer.map((entry) =>
                    entry.id === surface.id ? surface : entry,
                  )
                : [...withoutStandaloneExplorer, surface],
            };
          }),
        })),
      openTerminal: (ref, reserved = []) => {
        const threadKey = scopedThreadKey(ref);
        const current = get().byThreadKey[threadKey] ?? EMPTY_THREAD_STATE;
        const terminalId = nextTerminalId([...selectTerminalIds(current), ...reserved]);
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, threadKey, (thread) =>
            upsertSurface(thread, terminalSurface(terminalId)),
          ),
        }));
        return terminalId;
      },
      addTerminal: (ref, terminalId, title) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (thread) => {
            const surface = terminalSurface(terminalId, title);
            const added = upsertSurface(thread, surface, false);
            return { ...added, isOpen: thread.isOpen, activeSurfaceId: thread.activeSurfaceId ?? surface.id };
          }),
        })),
      openSandbox: (ref, sandboxId) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (thread) =>
            upsertSurface(thread, {
              id: `sandbox:${sandboxId}`,
              kind: "sandbox",
              resourceId: sandboxId,
              title: nextSandboxTitle(thread.surfaces),
            }),
          ),
        })),
      openArtifact: (ref, artifact) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            const surface = artifactSurface(artifact);
            // Reopened from a newer chip: same tab, refreshed name and icon.
            const surfaces = current.surfaces.some((entry) => entry.id === surface.id)
              ? current.surfaces.map((entry) => (entry.id === surface.id ? surface : entry))
              : [...current.surfaces, surface];
            return { isOpen: true, surfaces, activeSurfaceId: surface.id };
          }),
        })),
      activateSurface: (ref, surfaceId) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) =>
            current.surfaces.some((surface) => surface.id === surfaceId)
              ? { ...current, isOpen: true, activeSurfaceId: surfaceId }
              : current,
          ),
        })),
      closeSurface: (ref, surfaceId) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            const index = current.surfaces.findIndex((surface) => surface.id === surfaceId);
            if (index < 0) return current;
            const surfaces = current.surfaces.filter((surface) => surface.id !== surfaceId);
            if (current.activeSurfaceId !== surfaceId) {
              return { ...current, isOpen: surfaces.length > 0 && current.isOpen, surfaces };
            }
            const fallback = surfaces[Math.min(index, surfaces.length - 1)] ?? null;
            return {
              ...current,
              isOpen: surfaces.length > 0 && current.isOpen,
              surfaces,
              activeSurfaceId: fallback?.id ?? null,
            };
          }),
        })),
      closeOtherSurfaces: (ref, surfaceId) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            const surface = current.surfaces.find((entry) => entry.id === surfaceId);
            if (!surface || current.surfaces.length === 1) return current;
            return {
              ...current,
              isOpen: true,
              surfaces: [surface],
              activeSurfaceId: surface.id,
            };
          }),
        })),
      closeSurfacesToRight: (ref, surfaceId) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            const index = current.surfaces.findIndex((surface) => surface.id === surfaceId);
            if (index < 0 || index === current.surfaces.length - 1) return current;
            const surfaces = current.surfaces.slice(0, index + 1);
            const activeStillExists = surfaces.some(
              (surface) => surface.id === current.activeSurfaceId,
            );
            return {
              ...current,
              surfaces,
              activeSurfaceId: activeStillExists ? current.activeSurfaceId : surfaceId,
            };
          }),
        })),
      closeAllSurfaces: (ref) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) =>
            current.surfaces.length === 0
              ? current
              : { ...current, isOpen: false, surfaces: [], activeSurfaceId: null },
          ),
        })),
      reconcileBrowserSurfaces: (ref, tabIds) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            const validIds = new Set(tabIds.map((tabId) => `browser:${tabId}`));
            const nonBrowser = current.surfaces.filter((surface) => surface.kind !== "preview");
            const existingBrowser = current.surfaces.filter(
              (surface): surface is Extract<RightPanelSurface, { kind: "preview" }> =>
                surface.kind === "preview" &&
                surface.id !== "browser:new" &&
                validIds.has(surface.id),
            );
            const knownIds = new Set(existingBrowser.map((surface) => surface.id));
            const added = tabIds
              .filter((tabId) => !knownIds.has(`browser:${tabId}`))
              .map((tabId) => browserSurface(tabId));
            const surfaces = [...nonBrowser, ...existingBrowser, ...added];
            const activeStillExists = surfaces.some(
              (surface) => surface.id === current.activeSurfaceId,
            );
            const fallbackBrowser = surfaces.find((surface) => surface.kind === "preview");
            return {
              ...current,
              surfaces,
              activeSurfaceId: activeStillExists
                ? current.activeSurfaceId
                : (fallbackBrowser?.id ?? surfaces[0]?.id ?? null),
            };
          }),
        })),
      reconcileFileSurfaces: (ref, workspaceAvailable) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            if (workspaceAvailable) return current;
            const surfaces = current.surfaces.filter(
              (surface) => surface.kind !== "files" && surface.kind !== "file",
            );
            if (surfaces.length === current.surfaces.length) return current;
            const activeStillExists = surfaces.some(
              (surface) => surface.id === current.activeSurfaceId,
            );
            return {
              ...current,
              isOpen: surfaces.length > 0 ? current.isOpen : false,
              surfaces,
              activeSurfaceId: activeStillExists
                ? current.activeSurfaceId
                : (surfaces.at(-1)?.id ?? null),
            };
          }),
        })),
      show: (ref) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) =>
            current.isOpen ? current : { ...current, isOpen: true },
          ),
        })),
      close: (ref) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) =>
            current.isOpen ? { ...current, isOpen: false } : current,
          ),
        })),
      toggleVisibility: (ref) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => ({
            ...current,
            isOpen: !current.isOpen,
          })),
        })),
      toggle: (ref, kind) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            const active = current.surfaces.find(
              (surface) => surface.id === current.activeSurfaceId,
            );
            if (current.isOpen && active?.kind === kind) {
              return { ...current, isOpen: false };
            }
            if (kind === "preview") {
              const existing = current.surfaces.find((surface) => surface.kind === "preview");
              return upsertSurface(current, existing ?? browserSurface(null));
            }
            return upsertSurface(current, singletonSurface(kind));
          }),
        })),
      removeThread: (ref) =>
        set((state) => {
          const threadKey = scopedThreadKey(ref);
          if (!(threadKey in state.byThreadKey)) return state;
          const { [threadKey]: _removed, ...rest } = state.byThreadKey;
          return { byThreadKey: rest };
        }),
    }),
    {
      name: RIGHT_PANEL_STORAGE_KEY,
      version: RIGHT_PANEL_STORAGE_VERSION,
      storage: createJSONStorage(() =>
        resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
      ),
      partialize: (state) => ({ byThreadKey: state.byThreadKey }),
      migrate: migratePersistedRightPanelState,
    },
  ),
);

export function selectThreadRightPanelState(
  byThreadKey: Record<string, ThreadRightPanelState>,
  ref: ScopedThreadRef | null | undefined,
): ThreadRightPanelState {
  if (!ref) return EMPTY_THREAD_STATE;
  return byThreadKey[scopedThreadKey(ref)] ?? EMPTY_THREAD_STATE;
}

export function selectActiveRightPanel(
  byThreadKey: Record<string, ThreadRightPanelState>,
  ref: ScopedThreadRef | null | undefined,
): RightPanelKind | null {
  const state = selectThreadRightPanelState(byThreadKey, ref);
  if (!state.isOpen) return null;
  return state.surfaces.find((surface) => surface.id === state.activeSurfaceId)?.kind ?? null;
}

export function selectActiveRightPanelSurface(
  byThreadKey: Record<string, ThreadRightPanelState>,
  ref: ScopedThreadRef | null | undefined,
): RightPanelSurface | null {
  const state = selectThreadRightPanelState(byThreadKey, ref);
  if (!state.isOpen) return null;
  return state.surfaces.find((surface) => surface.id === state.activeSurfaceId) ?? null;
}
