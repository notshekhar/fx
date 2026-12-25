/** What the onboarding page asks of the shell (preload `window.loop.onboarding`). */
import { setTimeout as wait } from "node:timers/promises";

import { ipcMain } from "electron";

import type { Store } from "../store/index.js";
import type { MainWindow } from "../window/mainWindow.js";
import { PAINTED, UNVEIL, VEIL } from "./arrival.js";
import { noteOnboarded } from "./firstLaunch.js";
import { type OrenPicture, pictureOf } from "./picture.js";
import type { OnboardingWindow } from "./window.js";

/** Should oren never say it is drawn, it is shown as it is rather than not at all. */
const LONGEST_WAIT_MS = 5000;
const inTime = <T>(ready: Promise<T>): Promise<T | undefined> => Promise.race([ready, wait(LONGEST_WAIT_MS, undefined)]);

export interface OnboardingDeps {
  readonly onboarding: OnboardingWindow;
  readonly mainWindow: MainWindow;
  readonly store: Pick<Store, "settings">;
}

export function connectOnboarding({ onboarding, mainWindow, store }: OnboardingDeps): void {
  const drawn = Promise.withResolvers<void>();
  const unveil = () => mainWindow.run(UNVEIL);
  onboarding.onClosed = () => {
    mainWindow.endAway();
    // Closed between the two last steps, it would leave oren in its blur.
    void unveil();
  };
  const skip = () => {
    noteOnboarded(store);
    mainWindow.reveal();
    onboarding.end();
  };
  onboarding.onBroken = skip;
  ipcMain.handle("oren:onboarding.skip", skip);
  ipcMain.handle("oren:onboarding.replay", () => {
    onboarding.open("replay");
    mainWindow.hide();
  });
  ipcMain.handle("oren:onboarding.passClicks", (_event, through: boolean) => {
    // Linux reports no pointer while clicks pass through, so it would never find its way back in.
    if (process.platform !== "linux") onboarding.passClicksThrough(through);
  });
  ipcMain.handle("oren:onboarding.openOren", () => {
    mainWindow.load();
    return mainWindow.isNew ? inTime(drawn.promise) : undefined;
  });
  ipcMain.handle("oren:onboarding.orenDrawn", () => drawn.resolve());
  ipcMain.handle("oren:onboarding.showOren", () => {
    noteOnboarded(store);
    onboarding.stayOnTop();
    onboarding.passClicksThrough(true);
    mainWindow.reveal();
    return inTime(veiled(onboarding, mainWindow));
  });
  ipcMain.handle("oren:onboarding.unveilOren", unveil);
}

/** Takes oren's picture, and then puts it in a blur. It is beneath the page's sky: nobody sees either. */
async function veiled(onboarding: OnboardingWindow, mainWindow: MainWindow): Promise<OrenPicture | null> {
  await mainWindow.run(PAINTED);
  const [page, oren] = [onboarding.current, mainWindow.current];
  const picture = page && oren ? await pictureOf(oren, page.getContentBounds()) : null;
  await mainWindow.run(VEIL);
  return picture;
}
