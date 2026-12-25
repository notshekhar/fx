/**
 * The window oren's story is told in: see-through and as large as the main
 * window, so the page can paint over the desktop, draw a window of its own in
 * the middle, and at the end uncover the main window shown beneath it.
 */
import { BrowserWindow, screen } from "electron";

import { RENDERER_ORIGIN } from "../window/rendererProtocol.js";

/** `replay`: all of it once more, from Settings, on an oren that is already set up. */
export type OnboardingMode = "first" | "replay";

export class OnboardingWindow {
  readonly #preloadPath: string;
  #window: BrowserWindow | null = null;
  onClosed: () => void = () => {};
  /** The page is gone, and has left nothing but a see-through window in everybody's way. */
  onBroken: () => void = () => {};

  constructor(preloadPath: string) {
    this.#preloadPath = preloadPath;
  }

  get current(): BrowserWindow | null {
    return this.#window && !this.#window.isDestroyed() ? this.#window : null;
  }

  open(mode: OnboardingMode): void {
    if (this.current) return this.reveal();
    const window = new BrowserWindow({
      // The main window's own place (window/mainWindow.ts), which this one ends up covering exactly.
      ...screen.getPrimaryDisplay().workArea,
      transparent: true,
      frame: false,
      hasShadow: false,
      resizable: false,
      fullscreenable: false,
      webPreferences: {
        preload: this.#preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
        autoplayPolicy: "no-user-gesture-required",
      },
    });
    this.#window = window;
    window.on("closed", () => {
      this.#window = null;
      this.onClosed();
    });
    window.webContents.on("render-process-gone", () => this.onBroken());
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    void window.loadURL(`${RENDERER_ORIGIN}/onboarding.html#${mode}`);
  }

  reveal(): void {
    const window = this.current;
    if (!window) return;
    window.show();
    window.focus();
  }

  end(): void {
    this.current?.destroy();
  }

  forward(channel: string, payload: unknown): void {
    this.current?.webContents.send(channel, payload);
  }

  /** While the main window is shown, which would otherwise come out on top. */
  stayOnTop(): void {
    this.current?.setAlwaysOnTop(true);
  }

  /** The see-through part around the drawn window belongs to whatever is behind it. */
  passClicksThrough(through: boolean): void {
    this.current?.setIgnoreMouseEvents(through, { forward: true });
  }
}
