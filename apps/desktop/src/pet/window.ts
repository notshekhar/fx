/**
 * The window the pet lives in: see-through, as large as the screen, above
 * everything, and not there for the mouse. Only while the pointer is on the
 * pet does it take clicks. It never takes the keyboard, so whatever the person
 * types goes on going where it went.
 */
import { app, BrowserWindow } from "electron";

import { DEV_BUILD_FLAG } from "../window/devBuild.js";
import { RENDERER_ORIGIN } from "../window/rendererProtocol.js";
import type { Desktop } from "./desktop.js";
import { PET_CHANNEL, type PetMessage } from "./messages.js";
import type { Box } from "./surfaces.js";

const isMac = process.platform === "darwin";

export class PetWindow {
  readonly #preloadPath: string;
  #window: BrowserWindow | null = null;
  readonly #desktop: Pick<Desktop, "stayShown">;
  #isOverFullScreen = false;
  /** Its page crashed. Opened again it would most likely do so again, for ever: it stays away until it is closed on purpose. */
  #isBroken = false;

  constructor(preloadPath: string, desktop: Pick<Desktop, "stayShown">) {
    this.#preloadPath = preloadPath;
    this.#desktop = desktop;
  }

  get isBroken(): boolean {
    return this.#isBroken;
  }

  get current(): BrowserWindow | null {
    return this.#window && !this.#window.isDestroyed() ? this.#window : null;
  }

  open(area: Box): void {
    const window = new BrowserWindow({
      ...area,
      show: false,
      transparent: true,
      frame: false,
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      fullscreenable: false,
      focusable: false,
      skipTaskbar: true,
      // The first click on it is already one for the pet, though oren is behind.
      acceptFirstMouse: true,
      // A panel takes clicks without bringing oren forward.
      ...(isMac ? { type: "panel" } : {}),
      webPreferences: {
        preload: this.#preloadPath,
        additionalArguments: app.isPackaged ? [] : [DEV_BUILD_FLAG],
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
        // It is never in front, and still has to move.
        backgroundThrottling: false,
      },
    });
    this.#window = window;
    // Above the Dock, which it walks in front of.
    window.setAlwaysOnTop(true, "status");
    this.#showOnAllSpaces();
    this.#desktop.stayShown(window.getNativeWindowHandle());
    window.setIgnoreMouseEvents(true);
    window.once("ready-to-show", () => window.showInactive());
    window.on("closed", () => {
      if (this.#window === window) this.#window = null;
    });
    window.webContents.on("render-process-gone", () => {
      this.#isBroken = true;
      window.destroy();
    });
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    void window.loadURL(`${RENDERER_ORIGIN}/pet.html`);
  }

  place(area: Box): void {
    const window = this.current;
    if (!window) return;
    const now = window.getBounds();
    if (now.x !== area.x || now.y !== area.y || now.width !== area.width || now.height !== area.height) window.setBounds(area);
  }

  /** Over a full-screen oren it belongs there; over somebody's full-screen film it does not. */
  showOverFullScreen(on: boolean): void {
    if (on === this.#isOverFullScreen) return;
    this.#isOverFullScreen = on;
    this.#showOnAllSpaces();
  }

  #showOnAllSpaces(): void {
    this.current?.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: this.#isOverFullScreen, skipTransformProcessType: true });
  }

  catchMouse(on: boolean): void {
    this.current?.setIgnoreMouseEvents(!on);
  }

  send(message: PetMessage): void {
    this.current?.webContents.send(PET_CHANNEL, message);
  }

  close(): void {
    this.#isBroken = false;
    this.current?.destroy();
  }
}
