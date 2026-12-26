/** Settings → Pet, as the desktop shell keeps it (apps/desktop/src/pet/settings.ts). */
import { useEffect, useState } from "react";

import { type PetSettings, loopPet } from "./transport";

export interface PetSettingsState {
  /** Undefined until it is read, null where a computer cannot have a pet. */
  readonly settings: PetSettings | null | undefined;
  readonly save: (changes: Partial<PetSettings>) => Promise<unknown>;
  readonly isDevBuild: boolean;
}

export function usePetSettings(): PetSettingsState {
  const [settings, setSettings] = useState<PetSettings | null | undefined>(() => (loopPet() ? undefined : null));
  useEffect(() => {
    const shell = loopPet();
    if (!shell) return;
    void shell.settings().then(setSettings);
    // An agent may change them too, through oren's settings tools.
    return shell.onSettings(setSettings);
  }, []);
  // What it is now comes back through `onSettings`.
  return { settings, save: (changes) => loopPet()?.save(changes) ?? Promise.resolve(), isDevBuild: loopPet()?.isDevBuild ?? false };
}
