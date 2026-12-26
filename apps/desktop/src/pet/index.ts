/**
 * oren's pet: a small animal that lives on the desktop. The page in its window
 * simulates and draws it (apps/web src/pet); this side tells it what the page
 * cannot see: where the Dock and the windows are, where the
 * pointer is, and what the threads are doing.
 */
import { ipcMain, powerMonitor, screen } from "electron";

import type { NotificationTap } from "../ipc/coreBridge.js";
import type { MainWindow } from "../window/mainWindow.js";
import type { Desktop } from "./desktop.js";
import { PET_SETTINGS_CHANNEL, type PetRoom } from "./messages.js";
import type { PetSettings, PetSettingsStore } from "./settings.js";
import { type Box, surfacesOf } from "./surfaces.js";
import { ThreadWatch, type ThreadWatchDeps } from "./threads.js";
import { Watch } from "./watch.js";
import { PetWindow } from "./window.js";

export interface DesktopPetDeps {
  readonly settings: PetSettingsStore;
  readonly desktop: Desktop;
  readonly preloadPath: string;
  readonly mainWindow: Pick<MainWindow, "current" | "isFullScreen" | "forward">;
  /** Not while oren's story plays over the desktop, for one. */
  readonly mayBeSeen: () => boolean;
  readonly sessionRow: ThreadWatchDeps["sessionRow"];
  readonly openThread: (sessionId: string) => void;
}

/** Milliseconds between two looks at the desktop, and at the pointer. */
const DESK_EVERY = 250;
const DESK_WHILE_MOVING = 33;
const POINTER_EVERY = 16;

/** Wayland lets no window follow the pointer, or let clicks through. A see-through one over everything would only be in the way. */
export const canHavePet = process.platform !== "linux" || process.env["XDG_SESSION_TYPE"] !== "wayland";

export class DesktopPet {
  readonly #deps: DesktopPetDeps;
  readonly #window: PetWindow;
  readonly #threads: ThreadWatch;
  readonly #room: Watch<PetRoom | null>;
  readonly #pointer: Watch<Electron.Point>;
  #settings: PetSettings;
  #area: Box | null = null;
  #isListening = false;

  constructor(deps: DesktopPetDeps) {
    this.#deps = deps;
    this.#settings = deps.settings.current;
    this.#window = new PetWindow(deps.preloadPath, deps.desktop);
    this.#threads = new ThreadWatch({
      sessionRow: deps.sessionRow,
      onChange: (threads) => this.#window.send({ kind: "threads", threads }),
      onNews: (news) => this.#window.send({ kind: "news", news }),
    });
    this.#room = new Watch({ read: () => this.#look(), onChange: (room) => room && this.#window.send({ kind: "room", room }), every: DESK_EVERY, everyWhileMoving: DESK_WHILE_MOVING });
    this.#pointer = new Watch({ read: () => this.#pointerOnPage(), onChange: (at) => this.#window.send({ kind: "pointer", ...at }), every: POINTER_EVERY });
  }

  /** Goes to `connectCore` and `connectMachines`, to hear of threads. */
  get tap(): NotificationTap {
    return this.#threads.tap;
  }

  start(): void {
    this.#answerPages();
    this.#deps.settings.onChange((settings) => this.#change(settings));
    for (const [event, isResting] of [["lock-screen", true], ["suspend", true], ["unlock-screen", false], ["resume", false]] as const) {
      powerMonitor.on(event as "suspend", () => this.#window.send({ kind: "rest", isResting }));
    }
    this.#change(this.#settings);
  }

  stop(): void {
    this.#room.stop();
    this.#pointer.stop();
    this.#listen(false);
    this.#window.close();
  }

  #change(settings: PetSettings): void {
    this.#settings = settings;
    this.#deps.mainWindow.forward(PET_SETTINGS_CHANNEL, settings);
    if (!settings.on || !canHavePet) return this.stop();
    // The room first: a pet that no longer follows the pointer falls onto what is in it.
    this.#room.start();
    this.#room.look();
    this.#window.send({ kind: "settings", settings });
    this.#pointer.start();
    this.#listen(settings.followsCursor);
  }

  #listen(on: boolean): void {
    if (on === this.#isListening) return;
    this.#isListening = on;
    if (!on) return this.#deps.desktop.unlisten();
    this.#deps.desktop.listen((kind, value) => this.#window.send(kind === "tap" ? { kind, button: value } : { kind, by: value }));
  }

  /** Opens and moves the window along with what it is a window on, and says what is there. */
  #look(): PetRoom | null {
    if (!this.#deps.mayBeSeen()) {
      this.#window.close();
      return null;
    }
    if (this.#window.isBroken) return null;
    const area = (this.#area = this.#areaNow());
    if (this.#window.current) this.#window.place(area);
    else this.#window.open(area);
    this.#window.showOverFullScreen(this.#deps.mainWindow.isFullScreen());
    return { width: area.width, height: area.height, surfaces: this.#surfaces(area) };
  }

  /** The screen oren is on, or the one the pointer is on when the pet follows it. The menu bar is not part of it. */
  #areaNow(): Box {
    const { bounds, workArea } = this.#displayNow();
    if (process.platform !== "darwin") return workArea;
    return { x: bounds.x, y: workArea.y, width: bounds.width, height: bounds.y + bounds.height - workArea.y };
  }

  #displayNow(): Electron.Display {
    if (this.#settings.followsCursor) return screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const oren = this.#deps.mainWindow.current;
    if (oren?.isVisible() && !oren.isMinimized()) return screen.getDisplayMatching(oren.getBounds());
    return this.#area ? screen.getDisplayMatching(this.#area as Electron.Rectangle) : screen.getPrimaryDisplay();
  }

  #surfaces(area: Box): PetRoom["surfaces"] {
    const { desktop, mainWindow } = this.#deps;
    return surfacesOf({
      area,
      // It goes away when a window fills the screen.
      dock: mainWindow.isFullScreen() ? null : desktop.dock(),
      windows: desktop.windows() ?? [],
    });
  }

  #pointerOnPage(): Electron.Point {
    const { x, y } = screen.getCursorScreenPoint();
    return { x: x - (this.#area?.x ?? 0), y: y - (this.#area?.y ?? 0) };
  }

  #answerPages(): void {
    const { settings, openThread } = this.#deps;
    // The pet's own page.
    ipcMain.handle("oren:pet.ready", () => {
      this.#window.send({ kind: "settings", settings: this.#settings });
      // Neither has told this page anything yet.
      for (const watch of [this.#room, this.#pointer]) {
        watch.stop();
        watch.start();
      }
      this.#threads.tellAgain();
    });
    ipcMain.handle("oren:pet.catchMouse", (_event, on: boolean) => this.#window.catchMouse(on));
    ipcMain.handle("oren:pet.openThread", (_event, sessionId: string) => openThread(sessionId));
    // oren's.
    ipcMain.handle("oren:pet.settings", () => (canHavePet ? settings.current : null));
    ipcMain.handle("oren:pet.save", (_event, changes: Parameters<PetSettingsStore["save"]>[0]) => settings.save(changes));
  }
}
