/** Settings → Pet, as the desktop shell keeps it (pet-engine/desktop/settings). */
import type { PetSettings } from "pet-engine/desktop/protocol";
import { useEffect, useState } from "react";

import { loopPet } from "./transport";

export interface PetSettingsState {
  /** Undefined until it is read, null where a computer cannot have a pet. */
  readonly settings: PetSettings | null | undefined;
  readonly save: (changes: Partial<PetSettings>) => Promise<unknown>;
  /** Lets something happen to them now. */
  readonly surprise: () => void;
  /** Lets you draw floors and boxes for them on the screen. */
  readonly drawSurfaces: () => void;
  readonly isDevBuild: boolean;
  /** This computer can tell the pets what it plays. */
  readonly canHear: boolean;
}

export function usePetSettings(): PetSettingsState {
  const [settings, setSettings] = useState<PetSettings | null | undefined>(() => (loopPet() ? undefined : null));
  const [canHear, setCanHear] = useState(false);
  useEffect(() => {
    const shell = loopPet();
    if (!shell) return;
    void shell.settings().then(setSettings);
    void shell.canHear().then(setCanHear);
    // An agent may change them too, through oren's settings tools.
    return shell.onSettings(setSettings);
  }, []);
  // What it is now comes back through `onSettings`.
  return { settings, save: (changes) => loopPet()?.save(changes) ?? Promise.resolve(), surprise: () => void loopPet()?.surprise(), drawSurfaces: () => void loopPet()?.drawSurfaces(), isDevBuild: loopPet()?.isDevBuild ?? false, canHear };
}
