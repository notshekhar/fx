import type { PetKind } from "../../pet/engine/animals";
import type { WorkspaceBridges } from "../workspaceBridges";
import type { LoopFilesystemBridge } from "./filesystemBridge";
import type { LoopGitBridge } from "./gitBridge";
import type { LoopEvent } from "./host";
import type { LoopSandboxBridge } from "./sandboxBridge";
import type { LoopShellBridge } from "./shellBridge";
import type { LoopSourceControlBridge } from "./sourceControlBridge";
import type { LoopPtyBridge } from "./terminalBridge";

/** The host window itself — the one bridge that is about chrome, not data. */
export interface LoopWindowBridge {
  isFullscreen(): Promise<boolean>;
  onFullscreenChange(listener: (fullscreen: boolean) => void): () => void;
  /** Whether the window is in front. Optional: older shells lack it. */
  isFocused?(): Promise<boolean>;
  onFocusChange?(listener: (focused: boolean) => void): () => void;
  /** The page zoom factor; 1 at 100%. Optional: older shells lack it. */
  zoomFactor?(): number;
  /** Zoom everything but the canvas (Settings → Interface size). */
  setInterfaceZoom?(factor: number): void;
  /** A prompt's notification was clicked: open that thread. */
  onOpenSession?(listener: (sessionId: string) => void): () => void;
  /** ⌘+ / ⌘− / ⌘0, which the shell routes to the canvas. */
  onCanvasZoom?(listener: (step: "in" | "out" | "reset") => void): () => void;
}

/** oren's window as it is drawn (apps/desktop, onboarding/picture.ts), in CSS pixels, seen from the onboarding window. */
export interface OrenPicture {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Blue, green, red and alpha of every pixel, row by row from the top. */
  readonly pixels: Uint8Array;
}

/** oren's story on the first launch (apps/desktop/src/onboarding). */
export interface LoopOnboardingBridge {
  /** Plays it again, from Settings. Null in a released oren: it is for whoever works on it. */
  readonly replay: (() => Promise<void>) | null;
  /** Opens oren without the story, on a computer that cannot draw it. */
  skip(): Promise<void>;
  /** Clicks land on what is behind the window: for the see-through part around the drawn one. */
  passClicksThrough(through: boolean): Promise<void>;
  /** Loads oren out of sight, if it is not already; resolves once it is drawn. */
  openOren(): Promise<void>;
  /** Said by oren itself, once its first page is drawn. */
  orenDrawn(): Promise<void>;
  /**
   * Puts it in a blur beneath the onboarding window, which lets every click through from then on;
   * resolves with its picture, if it gave one.
   */
  showOren(): Promise<OrenPicture | null | undefined>;
  /** Lets it out of the blur, in step with the dots that land on it. */
  unveilOren(): Promise<void>;
}

/** Settings → Pet (apps/desktop/src/pet/settings.ts). */
export interface PetSettings {
  readonly on: boolean;
  readonly kind: PetKind;
  readonly size: "small" | "medium" | "large";
  readonly followsCursor: boolean;
  readonly showsSkeleton: boolean;
}

/** What the pet's page hears from the shell (apps/desktop/src/pet/messages.ts), in points from the page's top left. */
export interface PetRoom {
  readonly width: number;
  readonly height: number;
  readonly surfaces: readonly { readonly id: string; readonly from: number; readonly to: number; readonly top: number }[];
}

export interface PetThreads {
  readonly mood: "idle" | "working" | "needsYou";
  readonly count: number;
  readonly sessionId: string | null;
  readonly title: string;
}

export interface PetNews {
  readonly news: "done" | "failed";
  readonly sessionId: string;
  readonly title: string;
}

export type PetMessage =
  | { readonly kind: "settings"; readonly settings: PetSettings }
  | { readonly kind: "room"; readonly room: PetRoom }
  | { readonly kind: "pointer"; readonly x: number; readonly y: number }
  /** A mouse button went down anywhere: 0 left, 1 right, 2 middle. */
  | { readonly kind: "tap"; readonly button: number }
  | { readonly kind: "wheel"; readonly by: number }
  | { readonly kind: "threads"; readonly threads: PetThreads }
  | { readonly kind: "news"; readonly news: PetNews }
  /** Nobody can see it. */
  | { readonly kind: "rest"; readonly isResting: boolean };

/** The animal on the desktop (apps/desktop/src/pet). */
export interface LoopPetBridge {
  /** oren runs from source: whoever works on the pet can see its bones. */
  readonly isDevBuild: boolean;
  /** Null where a computer cannot have one. */
  settings(): Promise<PetSettings | null>;
  save(changes: Partial<PetSettings>): Promise<PetSettings>;
  onSettings(listener: (settings: PetSettings) => void): () => void;
  /** For the pet's own page, once it listens. */
  ready(): Promise<void>;
  onMessage(listener: (message: PetMessage) => void): () => void;
  /** Clicks go to the pet's window; otherwise they go to what is behind it. */
  catchMouse(on: boolean): Promise<void>;
  openThread(sessionId: string): Promise<void>;
}

/** The desktop app's connections to other machines (apps/desktop/src/machines). */
export interface LoopMachinesBridge {
  /** A core method, or one of that machine's `workspace.*` methods. */
  call(machineId: string, method: string, params: unknown): Promise<unknown>;
  onEvent(listener: (machineId: string, event: LoopEvent) => void): () => void;
  onWorkspace(listener: (machineId: string, channel: string, payload: unknown) => void): () => void;
}

/** The preload bridge. Kept structural so the renderer needs no Electron types. */
interface LoopDesktopBridge {
  call(method: string, params: unknown, cwd: string | undefined): Promise<unknown>;
  onEvent(listener: (event: LoopEvent) => void): () => void;
  /**
   * Core up/down. Optional: an older preload does not send it, and a shell
   * without it is exactly the shell this had before — no worse.
   */
  onStatus?(listener: (running: boolean) => void): () => void;
  /**
   * In-app updates — upstream's `DesktopBridge` update surface, hung off this
   * bridge rather than `window.desktopBridge`. See components/desktopUpdateBridge.ts.
   * Typed as `unknown` to keep this module free of contract imports.
   */
  updater?: unknown;
  /** Threads on the user's other machines. Absent outside the desktop app. */
  machines?: LoopMachinesBridge;
  onboarding?: LoopOnboardingBridge;
  pet?: LoopPetBridge;
  /** Folder-less calls route here. */
  anchorCwd(): Promise<string | undefined>;
  fs?: LoopFilesystemBridge;
  pty?: LoopPtyBridge;
  sandbox?: LoopSandboxBridge;
  git?: LoopGitBridge;
  shell?: LoopShellBridge;
  sourceControl?: LoopSourceControlBridge;
  window?: LoopWindowBridge;
  /**
   * The browser panel's webview control surface — upstream's
   * `DesktopPreviewBridge`, which lives here rather than on
   * `window.desktopBridge` (see components/preview/previewBridge.ts). Typed as
   * `unknown` to keep this module free of contract imports; the one consumer
   * narrows it.
   */
  preview?: unknown;
}

declare global {
  interface Window {
    loop?: LoopDesktopBridge;
  }
}

/** True when running inside the Electron shell rather than a browser. */
export function isDesktopShell(): boolean {
  return typeof window !== "undefined" && window.loop !== undefined;
}

/** The preload's bridge, read at call time: tests (and a reloaded preload) swap it. */
export function desktopBridge(): LoopDesktopBridge | undefined {
  return typeof window !== "undefined" ? window.loop : undefined;
}

/** One of the preload's workspace bridges: the same interfaces, each optional. */
export function preloadBridge<K extends keyof WorkspaceBridges>(key: K): WorkspaceBridges[K] | null {
  return (window.loop as Partial<WorkspaceBridges> | undefined)?.[key] ?? null;
}

/** The user's other machines — only the desktop shell can reach them. */
export function loopMachines(): LoopMachinesBridge | null {
  return desktopBridge()?.machines ?? null;
}

/** The story of the first launch — only the desktop shell can tell it. */
export function loopOnboarding(): LoopOnboardingBridge | null {
  return desktopBridge()?.onboarding ?? null;
}

/** The animal on the desktop — a browser tab has none. */
export function loopPet(): LoopPetBridge | null {
  return desktopBridge()?.pet ?? null;
}

/** The Script Sandbox bridge — only the desktop shell can run a script. */
export function loopSandbox(): LoopSandboxBridge | null {
  return desktopBridge()?.sandbox ?? null;
}

/** The host window, or null in a browser — a tab has no traffic lights. */
export function loopWindow(): LoopWindowBridge | null {
  return (typeof window !== "undefined" ? window.loop?.window : undefined) ?? null;
}
