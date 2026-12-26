/** The one ordinary window: which animal, and how it lives. */
import { app, BrowserWindow, ipcMain, screen } from "electron";

import type { PetPage } from "pet-engine/desktop/window";

import type { LoginItem } from "./loginItem";
import { LOGIN_CHANNELS } from "./settingsBridge";

/** The page scrolls, so only its height is yours to change. */
const WIDTH = 520;
const HEIGHT = { least: 420, wanted: 820 };

/** As high as it wants to be, or as the screen has room for under its title bar. */
const heightHere = (): number => Math.min(HEIGHT.wanted, screen.getPrimaryDisplay().workAreaSize.height - 40);

/** A Mac would go to the desktop the window was left on. For a moment it is on all of them, and then only on this one. */
function showOnThisDesktop(window: BrowserWindow): void {
  if (process.platform !== "darwin") return window.show();
  window.setVisibleOnAllWorkspaces(true, { skipTransformProcessType: true });
  window.show();
  window.setVisibleOnAllWorkspaces(false, { skipTransformProcessType: true });
}

export class SettingsWindow {
  readonly #page: PetPage;
  #window: BrowserWindow | null = null;

  constructor(page: PetPage, login: LoginItem) {
    this.#page = page;
    ipcMain.handle(LOGIN_CHANNELS.read, () => (login.canChange ? login.isOn : null));
    ipcMain.handle(LOGIN_CHANNELS.set, (_event, isOn: boolean) => login.set(isOn));
  }

  /** In front of everything, wherever it was: covered, minimized or on another desktop. */
  open(): void {
    const window = (this.#window ??= this.#create());
    if (window.isMinimized()) window.restore();
    showOnThisDesktop(window);
    // An app without a Dock icon is not brought forward by showing a window.
    app.focus({ steal: true });
  }

  send(channel: string, value: unknown): void {
    this.#window?.webContents.send(channel, value);
  }

  #create(): BrowserWindow {
    const { url, preloadPath, preloadArguments = [] } = this.#page;
    const window = new BrowserWindow({
      width: WIDTH,
      height: heightHere(),
      minWidth: WIDTH,
      maxWidth: WIDTH,
      minHeight: HEIGHT.least,
      useContentSize: true,
      maximizable: false,
      fullscreenable: false,
      title: app.getName(),
      // Elsewhere the frame is where the button to close it is.
      titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
      autoHideMenuBar: true,
      webPreferences: { preload: preloadPath, additionalArguments: preloadArguments, contextIsolation: true, nodeIntegration: false, sandbox: false },
    });
    window.on("closed", () => (this.#window = null));
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    void window.loadURL(url);
    return window;
  }
}
