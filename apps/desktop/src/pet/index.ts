/** oren's pet: the ones of pet-engine, which here also tells what the threads are doing. */
import { ipcMain } from "electron";

import type { Desktop } from "pet-engine/desktop/desktop";
import type { Ears } from "pet-engine/desktop/ears";
import { DesktopPet, type PetOwner } from "pet-engine/desktop/desktopPet";
import type { PetSettingsStore } from "pet-engine/desktop/settings";
import type { PetPage } from "pet-engine/desktop/window";
import { PET_CHANNELS } from "pet-engine/desktop/channels";

import type { NotificationTap } from "../ipc/coreBridge.js";
import type { MainWindow } from "../window/mainWindow.js";
import { OPEN_THREAD_CHANNEL } from "./channels.js";
import { ThreadWatch, type ThreadMessage, type ThreadWatchDeps } from "./threads.js";

export interface OrenPetDeps {
  readonly settings: PetSettingsStore;
  readonly desktop: Desktop;
  readonly ears: Ears;
  readonly page: PetPage;
  readonly mainWindow: Pick<MainWindow, "current" | "isFullScreen" | "forward">;
  /** Not while oren's story plays over the desktop, for one. */
  readonly mayBeSeen: () => boolean;
  readonly sessionRow: ThreadWatchDeps["sessionRow"];
  readonly openThread: (sessionId: string) => void;
}

export class OrenPet {
  readonly #pet: DesktopPet;
  readonly #threads: ThreadWatch;
  readonly #openThread: OrenPetDeps["openThread"];

  constructor({ settings, desktop, ears, page, mainWindow, mayBeSeen, sessionRow, openThread }: OrenPetDeps) {
    this.#openThread = openThread;
    this.#threads = new ThreadWatch({
      sessionRow,
      onChange: (threads) => this.#tell({ kind: "threads", threads }),
      onNews: (news) => this.#tell({ kind: "news", news }),
    });
    const owner: PetOwner = {
      mayBeSeen,
      bounds: () => {
        const window = mainWindow.current;
        return window?.isVisible() && !window.isMinimized() ? window.getBounds() : null;
      },
      isFullScreen: () => mainWindow.isFullScreen(),
      settingsChanged: (changed) => mainWindow.forward(PET_CHANNELS.settingsChanged, changed),
      pageReady: () => this.#threads.tellAgain(),
    };
    this.#pet = new DesktopPet({ settings, desktop, ears, page, owner });
  }

  #tell(message: ThreadMessage): void {
    this.#pet.tell({ kind: "app", message });
  }

  /** Goes to `connectCore` and `connectMachines`, to hear of threads. */
  get tap(): NotificationTap {
    return this.#threads.tap;
  }

  start(): void {
    ipcMain.handle(OPEN_THREAD_CHANNEL, (_event, sessionId: string) => this.#openThread(sessionId));
    this.#pet.start();
  }

  stop(): void {
    this.#pet.stop();
  }
}
