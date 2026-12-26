/** What the settings page can ask of the app, besides the pet's own (pet-engine/desktop/protocol). */
import type { PetBridge } from "pet-engine/desktop/protocol";

/** How a preload is told that the app runs from source: it cannot ask `app.isPackaged`. */
export const DEV_BUILD_FLAG = "--zoomies-dev-build";

export const LOGIN_CHANNELS = { read: "login.read", set: "login.set" } as const;

export interface ZoomiesBridge {
  readonly pet: PetBridge;
  readonly login: {
    /** Null where it cannot be changed. */
    read(): Promise<boolean | null>;
    set(isOn: boolean): Promise<void>;
  };
}

declare global {
  interface Window {
    readonly zoomies: ZoomiesBridge;
  }
}
