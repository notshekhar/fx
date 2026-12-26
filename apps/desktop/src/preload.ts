/**
 * The `window.loop` bridge.
 *
 * This is the exact shape `apps/web/src/loop/transport.ts` looks for, and the
 * only thing the renderer is given: one call, one event subscription, one
 * anchor folder. Node stays on this side of `contextIsolation` — the renderer
 * gets three functions, not a process handle.
 */
import { contextBridge, ipcRenderer, webFrame, webUtils } from "electron";

import { TERMINAL_PORT_CHANNEL } from "./hostProtocol.js";
import type { OrenPicture } from "./onboarding/picture.js";
import { PET_CHANNEL, PET_SETTINGS_CHANNEL, type PetMessage } from "./pet/messages.js";
import type { PetSettings } from "./pet/settings.js";
import type { Box } from "./pet/surfaces.js";
import { DEV_BUILD_FLAG } from "./window/devBuild.js";

interface LoopEvent {
  readonly sessionId: string;
  readonly seq: number;
  readonly part: unknown;
}

/**
 * Turn the main process's `{ok, value|error}` envelope back into a promise
 * that resolves or throws.
 *
 * `loop:call` answers in an envelope so that an ordinary RPC failure — an
 * unknown session, a method an older loop does not have — does not reject
 * inside `ipcMain.handle`, which makes Electron log a stack trace for
 * something the renderer handles perfectly well. The error still reaches the
 * caller; it just no longer looks like a crash. See main.ts.
 *
 * An answer that is not an envelope is passed through, so a build where only
 * one side has been updated still works.
 */
function unwrap(answer: unknown): unknown {
  if (typeof answer !== "object" || answer === null || !("ok" in answer)) return answer;
  const envelope = answer as { ok: boolean; value?: unknown; error?: string };
  if (envelope.ok) return envelope.value;
  throw new Error(envelope.error ?? "oren call failed");
}

const listeners = new Set<(event: LoopEvent) => void>();

ipcRenderer.on("loop:event", (_event, payload: LoopEvent) => {
  for (const listener of listeners) listener(payload);
});

const machineEventListeners = new Set<(machineId: string, event: LoopEvent) => void>();
ipcRenderer.on("oren:machine.event", (_event, { machineId, event }: { machineId: string; event: LoopEvent }) => {
  for (const listener of machineEventListeners) listener(machineId, event);
});

const machineWorkspaceListeners = new Set<(machineId: string, channel: string, payload: unknown) => void>();
ipcRenderer.on("oren:machine.workspace", (_event, message: { machineId: string; channel: string; payload: unknown }) => {
  for (const listener of machineWorkspaceListeners) listener(message.machineId, message.channel, message.payload);
});

const terminalListeners = new Set<(event: unknown) => void>();
const emitTerminal = (payload: unknown) => {
  for (const listener of terminalListeners) listener(payload);
};

/**
 * Terminal output arrives by whichever road the host has.
 *
 * The direct one is a MessagePort transferred from the workspace host, so PTY
 * bytes reach here without the main process reading and re-forwarding every
 * one of them. The ipc road stays as the fallback for the window before that
 * port is handed over, and for a host that has just restarted without one.
 *
 * The host writes to exactly one of them per event, never both, so feeding a
 * single listener set from both cannot double up. Main re-sends the port on
 * every load, so a reload replaces this rather than accumulating.
 */
ipcRenderer.on("loop:terminal", (_event, payload: unknown) => emitTerminal(payload));

let terminalPort: MessagePort | null = null;
ipcRenderer.on(TERMINAL_PORT_CHANNEL, (event) => {
  terminalPort?.close();
  const port = event.ports[0] ?? null;
  terminalPort = port;
  if (!port) return;
  port.onmessage = (message) => emitTerminal(message.data);
  port.start();
});

const updateStateListeners = new Set<(state: unknown) => void>();
ipcRenderer.on("loop:update.state", (_event, state: unknown) => {
  for (const listener of updateStateListeners) listener(state);
});

const gitChangeListeners = new Set<(event: { cwd: string }) => void>();
ipcRenderer.on("loop:gitChanged", (_event, payload: { cwd: string }) => {
  for (const listener of gitChangeListeners) listener(payload);
});

const gitActionListeners = new Set<(event: unknown) => void>();
ipcRenderer.on("loop:gitAction", (_event, payload: unknown) => {
  for (const listener of gitActionListeners) listener(payload);
});

const sandboxListeners = new Set<(event: unknown) => void>();
ipcRenderer.on("loop:sandbox", (_event, payload: unknown) => {
  for (const listener of sandboxListeners) listener(payload);
});

const focusListeners = new Set<(focused: boolean) => void>();
ipcRenderer.on("loop:window.focus", (_event, focused: boolean) => {
  for (const listener of focusListeners) listener(focused);
});

const fullscreenListeners = new Set<(fullscreen: boolean) => void>();
ipcRenderer.on("loop:fullscreen", (_event, fullscreen: boolean) => {
  for (const listener of fullscreenListeners) listener(fullscreen);
});

const previewStateListeners = new Set<(tabId: string, state: unknown) => void>();
ipcRenderer.on("loop:preview.state", (_event, state: { tabId: string }) => {
  for (const listener of previewStateListeners) listener(state.tabId, state);
});

const previewFrameListeners = new Set<(frame: unknown) => void>();
ipcRenderer.on("loop:preview.frame", (_event, frame: unknown) => {
  for (const listener of previewFrameListeners) listener(frame);
});

/**
 * Operations the browser panel offers but oren's shell does not implement.
 *
 * A missing method would be a `TypeError` deep inside the panel; this is the
 * same refusal said in a sentence the toast can show. See preview.ts for what
 * is and is not wired.
 */
function unsupported(what: string): () => Promise<never> {
  return () => Promise.reject(new Error(`${what} isn't supported in oren yet.`));
}

/** Hears a channel until the answer is called. */
function listen<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: unknown, payload: T) => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.off(channel, handler);
}

contextBridge.exposeInMainWorld("loop", {
  /**
   * Where dropped or pasted files live on disk. Delta puts a file that is not
   * an image into the message as its path; the renderer cannot see paths.
   */
  files: {
    /** A dropped/pasted `File`'s path, or null for one that is not on disk (a screenshot). */
    pathFor(file: File): string | null {
      try {
        return webUtils.getPathForFile(file) || null;
      } catch {
        return null;
      }
    },
    /** The paths of files copied in Finder / Explorer. */
    clipboardPaths: (): Promise<string[]> => ipcRenderer.invoke("loop:clipboard.filePaths"),
  },
  call(method: string, params: unknown, cwd: string | undefined): Promise<unknown> {
    // `cwd` rides as a parameter rather than picking a process: one core
    // serves every project, because sessions carry their own cwd.
    const withCwd =
      cwd === undefined ? params : { cwd, ...(params as Record<string, unknown> | undefined) };
    return ipcRenderer.invoke("loop:call", { method, params: withCwd }).then(unwrap);
  },
  onEvent(listener: (event: LoopEvent) => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /**
   * Threads on other machines (src/machines). `call` also takes that
   * machine's `workspace.*` methods, and their output arrives on `onWorkspace`.
   */
  machines: {
    call: (machineId: string, method: string, params: unknown): Promise<unknown> =>
      ipcRenderer.invoke("loop:call", { method, params, machineId }).then(unwrap),
    onEvent(listener: (machineId: string, event: LoopEvent) => void): () => void {
      machineEventListeners.add(listener);
      return () => machineEventListeners.delete(listener);
    },
    onWorkspace(listener: (machineId: string, channel: string, payload: unknown) => void): () => void {
      machineWorkspaceListeners.add(listener);
      return () => machineWorkspaceListeners.delete(listener);
    },
  },
  /**
   * In-app updates, shaped as upstream's `DesktopBridge` update surface.
   *
   * Hung off `window.loop` rather than `window.desktopBridge` for the same
   * reason as `preview`: exposing that name would flip the renderer's
   * `isElectron` and route auth, connection setup and much else down upstream
   * paths this shell has never had. The renderer's update UI already exists and
   * only needs these five methods.
   */
  updater: {
    getUpdateState: () => ipcRenderer.invoke("loop:update.state"),
    checkForUpdate: () => ipcRenderer.invoke("loop:update.check"),
    downloadUpdate: () => ipcRenderer.invoke("loop:update.download"),
    installUpdate: () => ipcRenderer.invoke("loop:update.install"),
    /** For the toast's release-notes link; main refuses anything but http(s). */
    openExternal: (url: string) => ipcRenderer.invoke("loop:update.openExternal", { url }),
    onUpdateState(listener: (state: unknown) => void): () => void {
      updateStateListeners.add(listener);
      return () => updateStateListeners.delete(listener);
    },
  },
  fs: {
    list(cwd: string) {
      return ipcRenderer.invoke("loop:fs.list", { cwd });
    },
    read(cwd: string, relativePath: string) {
      return ipcRenderer.invoke("loop:fs.read", { cwd, relativePath });
    },
    write(cwd: string, relativePath: string, contents: string) {
      return ipcRenderer.invoke("loop:fs.write", { cwd, relativePath, contents });
    },
    readAsset(absolutePath: string) {
      return ipcRenderer.invoke("loop:fs.readAsset", { absolutePath });
    },
    browse(partialPath: string, cwd: string | undefined) {
      return ipcRenderer.invoke("loop:fs.browse", { partialPath, cwd });
    },
    createDirectory(path: string) {
      return ipcRenderer.invoke("loop:fs.createDirectory", { path });
    },
    /** ⌘⇧F: ripgrep over the project, or a walk without it (workspace/contentSearch.ts). */
    searchContents(input: unknown) {
      return ipcRenderer.invoke("loop:fs.searchContents", input);
    },
    /** The project's oren.json actions (workspace/projectConfig.ts). */
    projectConfig(cwd: string) {
      return ipcRenderer.invoke("loop:fs.projectConfig", { cwd });
    },
  },
  sourceControl: {
    lookup: (repository: string) => ipcRenderer.invoke("loop:sc.lookup", { repository }),
    /** Pull requests, read through `gh` (core workspace/pullRequests.ts). */
    listPullRequests: (input: { cwd: string; state?: string; involvement?: string; limit?: number }) =>
      ipcRenderer.invoke("loop:pr.list", input),
    pullRequestDetail: (cwd: string, number: number) =>
      ipcRenderer.invoke("loop:pr.detail", { cwd, number }),
    pullRequestDiff: (cwd: string, number: number) => ipcRenderer.invoke("loop:pr.diff", { cwd, number }),
    pullRequestConversation: (cwd: string, number: number) =>
      ipcRenderer.invoke("loop:pr.conversation", { cwd, number }),
    pullRequestAction: (cwd: string, number: number, action: unknown) =>
      ipcRenderer.invoke("loop:pr.action", { cwd, number, action }),
    /** Signing `gh` in without a terminal (core workspace/githubAuth.ts). */
    githubLoginStart: () => ipcRenderer.invoke("loop:gh.loginStart", {}),
    githubLoginStatus: (id: string) => ipcRenderer.invoke("loop:gh.loginStatus", { id }),
    githubLoginCancel: (id: string) => ipcRenderer.invoke("loop:gh.loginCancel", { id }),
    githubLoginWithToken: (token: string) => ipcRenderer.invoke("loop:gh.loginToken", { token }),
    clone: (input: unknown) => ipcRenderer.invoke("loop:sc.clone", input),
    publish: (input: unknown) => ipcRenderer.invoke("loop:sc.publish", input),
  },
  shell: {
    which: (commands: string[]) => ipcRenderer.invoke("loop:shell.which", { commands }),
    launch: (command: string | null, args: string[], target: string) =>
      ipcRenderer.invoke("loop:shell.launch", { command, args, target }),
  },
  git: {
    refs: (cwd: string) => ipcRenderer.invoke("loop:git.refs", { cwd }),
    status: (cwd: string) => ipcRenderer.invoke("loop:git.status", { cwd }),
    /** Push instead of poll; see core's workspace/gitWatch.ts. */
    watch: (cwd: string, id: string) => ipcRenderer.invoke("loop:git.watch", { cwd, id }),
    unwatch: (id: string) => ipcRenderer.invoke("loop:git.unwatch", { id }),
    onChanged(listener: (event: { cwd: string }) => void): () => void {
      gitChangeListeners.add(listener);
      return () => gitChangeListeners.delete(listener);
    },
    init: (cwd: string) => ipcRenderer.invoke("loop:git.init", { cwd }),
    diffPreview: (cwd: string, options: { baseRef?: string; ignoreWhitespace?: boolean; contextLines?: number }) =>
      ipcRenderer.invoke("loop:git.diffPreview", { cwd, ...options }),
    runStackedAction: (input: unknown) => ipcRenderer.invoke("loop:git.runStackedAction", input),
    discover: () => ipcRenderer.invoke("loop:git.discover"),
    /**
     * Index writes. Each answers with the repository's fresh status, so the
     * panel repaints from what git did rather than predicting it.
     */
    stage: (cwd: string, paths: readonly string[]) =>
      ipcRenderer.invoke("loop:git.stage", { cwd, paths }),
    unstage: (cwd: string, paths: readonly string[]) =>
      ipcRenderer.invoke("loop:git.unstage", { cwd, paths }),
    discard: (cwd: string, input: { tracked?: readonly string[]; untracked?: readonly string[] }) =>
      ipcRenderer.invoke("loop:git.discard", { cwd, ...input }),
    stageContent: (cwd: string, path: string, content: string) =>
      ipcRenderer.invoke("loop:git.stageContent", { cwd, path, content }),
    fileAtRevision: (cwd: string, revision: "HEAD" | "index", path: string) =>
      ipcRenderer.invoke("loop:git.fileAtRevision", { cwd, revision, path }),
    conflictStages: (cwd: string, path: string) =>
      ipcRenderer.invoke("loop:git.conflictStages", { cwd, path }),
    onActionProgress(listener: (event: unknown) => void): () => void {
      gitActionListeners.add(listener);
      return () => gitActionListeners.delete(listener);
    },
  },
  pty: {
    open: (input: unknown) => ipcRenderer.invoke("loop:pty.open", input),
    restart: (input: unknown) => ipcRenderer.invoke("loop:pty.restart", input),
    snapshot: (threadId: string, terminalId: string) =>
      ipcRenderer.invoke("loop:pty.snapshot", { threadId, terminalId }),
    list: () => ipcRenderer.invoke("loop:pty.list"),
    write: (threadId: string, terminalId: string, data: string) =>
      ipcRenderer.invoke("loop:pty.write", { threadId, terminalId, data }),
    resize: (threadId: string, terminalId: string, cols: number, rows: number) =>
      ipcRenderer.invoke("loop:pty.resize", { threadId, terminalId, cols, rows }),
    clear: (threadId: string, terminalId: string) =>
      ipcRenderer.invoke("loop:pty.clear", { threadId, terminalId }),
    close: (threadId: string, terminalId: string | undefined) =>
      ipcRenderer.invoke("loop:pty.close", { threadId, terminalId }),
    onOutput(listener: (event: unknown) => void): () => void {
      terminalListeners.add(listener);
      return () => terminalListeners.delete(listener);
    },
  },
  /** The Script Sandbox: runs a JS/TS snippet and streams its output (workspace/sandbox.ts). */
  sandbox: {
    run: (input: unknown) => ipcRenderer.invoke("loop:sandbox.run", input),
    kill: (runId: string) => ipcRenderer.invoke("loop:sandbox.kill", { runId }),
    onEvent(listener: (event: unknown) => void): () => void {
      sandboxListeners.add(listener);
      return () => sandboxListeners.delete(listener);
    },
  },
  /**
   * The browser panel's half of the webview.
   *
   * Shaped as upstream's `DesktopPreviewBridge` (apps/web/src/loop/contracts/ipc.ts)
   * because that is what the panel calls — but hung off `window.loop`, not
   * `window.desktopBridge`. Exposing the latter would flip the renderer's
   * `isElectron` to true and route auth, connection setup and the update
   * checker through upstream desktop methods this shell has never had.
   */
  preview: {
    getPreviewConfig: () => ipcRenderer.invoke("loop:preview.config"),
    createTab: (tabId: string) => ipcRenderer.invoke("loop:preview.createTab", { tabId }),
    closeTab: (tabId: string) => ipcRenderer.invoke("loop:preview.closeTab", { tabId }),
    registerWebview: (tabId: string, webContentsId: number) =>
      ipcRenderer.invoke("loop:preview.registerWebview", { tabId, webContentsId }),
    navigate: (tabId: string, url: string) =>
      ipcRenderer.invoke("loop:preview.navigate", { tabId, url }),
    goBack: (tabId: string) => ipcRenderer.invoke("loop:preview.goBack", { tabId }),
    goForward: (tabId: string) => ipcRenderer.invoke("loop:preview.goForward", { tabId }),
    refresh: (tabId: string) => ipcRenderer.invoke("loop:preview.refresh", { tabId }),
    hardReload: (tabId: string) => ipcRenderer.invoke("loop:preview.hardReload", { tabId }),
    zoomIn: (tabId: string) => ipcRenderer.invoke("loop:preview.zoomIn", { tabId }),
    zoomOut: (tabId: string) => ipcRenderer.invoke("loop:preview.zoomOut", { tabId }),
    resetZoom: (tabId: string) => ipcRenderer.invoke("loop:preview.resetZoom", { tabId }),
    setColorScheme: (tabId: string, colorScheme: string) =>
      ipcRenderer.invoke("loop:preview.setColorScheme", { tabId, colorScheme }),
    openDevTools: (tabId: string) => ipcRenderer.invoke("loop:preview.openDevTools", { tabId }),
    clearCookies: () => ipcRenderer.invoke("loop:preview.clearCookies"),
    clearCache: () => ipcRenderer.invoke("loop:preview.clearCache"),
    captureScreenshot: (tabId: string) => ipcRenderer.invoke("loop:preview.screenshot", { tabId }),
    revealArtifact: (path: string) => ipcRenderer.invoke("loop:preview.revealArtifact", { path }),
    copyArtifactToClipboard: (path: string) =>
      ipcRenderer.invoke("loop:preview.copyArtifact", { path }),
    // The picker paints its own fixed highlight (apps/desktop/src/previewPicker.ts)
    // rather than a themed overlay, so there is nothing to push a theme into —
    // but the host syncs one on every theme change and must not see a rejection.
    setAnnotationTheme: () => Promise.resolve(),
    pickElement: (tabId: string) => ipcRenderer.invoke("loop:preview.pickElement", { tabId }),
    cancelPickElement: (tabId: string) =>
      ipcRenderer.invoke("loop:preview.cancelPickElement", { tabId }),
    pictureInPicture: {
      open: unsupported("Popping the preview out"),
      close: unsupported("Popping the preview out"),
    },
    recording: {
      startScreencast: (tabId: string) =>
        ipcRenderer.invoke("loop:preview.startScreencast", { tabId }),
      stopScreencast: (tabId: string) =>
        ipcRenderer.invoke("loop:preview.stopScreencast", { tabId }),
      save: (tabId: string, mimeType: string, data: Uint8Array) =>
        ipcRenderer.invoke("loop:preview.saveRecording", { tabId, mimeType, data }),
      onFrame(listener: (frame: unknown) => void): () => void {
        previewFrameListeners.add(listener);
        return () => previewFrameListeners.delete(listener);
      },
    },
    // Reached only when the agent drives the browser, which needs server-side
    // methods loop does not implement (`previewAutomation.*` all fail).
    automation: {
      status: unsupported("Browser automation"),
      snapshot: unsupported("Browser automation"),
      click: unsupported("Browser automation"),
      type: unsupported("Browser automation"),
      press: unsupported("Browser automation"),
      scroll: unsupported("Browser automation"),
      evaluate: unsupported("Browser automation"),
      waitFor: unsupported("Browser automation"),
    },
    onStateChange(listener: (tabId: string, state: unknown) => void): () => void {
      previewStateListeners.add(listener);
      return () => previewStateListeners.delete(listener);
    },
    /** No agent cursor without automation, so this never fires. */
    onPointerEvent(): () => void {
      return () => {};
    },
  },
  window: {
    /** macOS hides the traffic lights in fullscreen, so the header's inset
        for them has to come back off. */
    isFullscreen(): Promise<boolean> {
      return ipcRenderer.invoke("loop:window.isFullscreen");
    },
    onFullscreenChange(listener: (fullscreen: boolean) => void): () => void {
      fullscreenListeners.add(listener);
      return () => fullscreenListeners.delete(listener);
    },
    /** From BrowserWindow, not the document: focusing a <webview> blurs the
        document while the window is still in front. */
    isFocused(): Promise<boolean> {
      return ipcRenderer.invoke("loop:window.isFocused");
    },
    onFocusChange(listener: (focused: boolean) => void): () => void {
      focusListeners.add(listener);
      return () => focusListeners.delete(listener);
    },
    /** The page zoom (⌘+ / ⌘−). The traffic lights don't zoom, so the title
        bar sizes itself against this to stay level with them. */
    zoomFactor(): number {
      return webFrame.getZoomFactor();
    },
    /** The interface size from Settings: the zoom of everything but the canvas. */
    setInterfaceZoom(factor: number): void {
      if (Number.isFinite(factor) && factor > 0) webFrame.setZoomFactor(factor);
    },
    /** A notification was clicked: open this thread. */
    onOpenSession(listener: (sessionId: string) => void): () => void {
      const handler = (_event: unknown, sessionId: string) => listener(sessionId);
      ipcRenderer.on("loop:open-session", handler);
      return () => ipcRenderer.off("loop:open-session", handler);
    },
    /** ⌘+ / ⌘− / ⌘0, routed to the canvas instead of the page (mainWindow.ts). */
    onCanvasZoom(listener: (step: "in" | "out" | "reset") => void): () => void {
      const handler = (_event: unknown, step: "in" | "out" | "reset") => listener(step);
      ipcRenderer.on("loop:canvas.zoom", handler);
      return () => ipcRenderer.off("loop:canvas.zoom", handler);
    },
  },
  /** oren's story on the first launch (src/onboarding). */
  onboarding: {
    /** Plays it again, from Settings. For whoever works on it: a released oren has none. */
    replay: process.argv.includes(DEV_BUILD_FLAG) ? (): Promise<void> => ipcRenderer.invoke("oren:onboarding.replay") : null,
    /** Opens oren without the story, on a computer that cannot draw it. */
    skip: (): Promise<void> => ipcRenderer.invoke("oren:onboarding.skip"),
    passClicksThrough: (through: boolean): Promise<void> => ipcRenderer.invoke("oren:onboarding.passClicks", through),
    /** Loads oren out of sight, if it is not already; resolves once it is drawn. */
    openOren: (): Promise<void> => ipcRenderer.invoke("oren:onboarding.openOren"),
    /** Said by oren itself, once its first page is drawn. */
    orenDrawn: (): Promise<void> => ipcRenderer.invoke("oren:onboarding.orenDrawn"),
    /** Puts it beneath this window, in a blur; resolves with its picture, if it gave one. */
    showOren: (): Promise<OrenPicture | null | undefined> => ipcRenderer.invoke("oren:onboarding.showOren"),
    unveilOren: (): Promise<void> => ipcRenderer.invoke("oren:onboarding.unveilOren"),
  },
  /** The animal on the desktop (src/pet). */
  pet: {
    /** oren runs from source: whoever works on the pet can see its bones. */
    isDevBuild: process.argv.includes(DEV_BUILD_FLAG),
    /** Null where a computer cannot have one. */
    settings: (): Promise<PetSettings | null> => ipcRenderer.invoke("oren:pet.settings"),
    save: (changes: Partial<PetSettings>): Promise<PetSettings> => ipcRenderer.invoke("oren:pet.save", changes),
    onSettings: (listener: (settings: PetSettings) => void) => listen(PET_SETTINGS_CHANNEL, listener),
    /** For the pet's own page, once it listens. */
    ready: (): Promise<void> => ipcRenderer.invoke("oren:pet.ready"),
    onMessage: (listener: (message: PetMessage) => void) => listen(PET_CHANNEL, listener),
    catchMouse: (on: boolean): Promise<void> => ipcRenderer.invoke("oren:pet.catchMouse", on),
    openThread: (sessionId: string): Promise<void> => ipcRenderer.invoke("oren:pet.openThread", sessionId),
  },
  anchorCwd(): Promise<string | undefined> {
    return ipcRenderer
      .invoke("loop:call", { method: "server.info", params: {} })
      .then(unwrap)
      .then((info) => (info as { defaults?: { cwd?: string } } | undefined)?.defaults?.cwd)
      .catch(() => undefined);
  },
});
