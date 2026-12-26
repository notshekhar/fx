/** The pet's settings among oren's own, for its settings tools. */
import type { PetSettings } from "pet-engine/desktop/protocol";
import { PET_SETTINGS, type PetSettingsStore } from "pet-engine/desktop/settings";

import type { AppSetting } from "../core/settingsCatalog.js";

/** `showsSkeleton` and `showsSurfaces` are for whoever works on the pet, and `friends` is a list, which the settings tools do not know. */
const DESCRIPTIONS: Record<Exclude<keyof PetSettings, "showsSkeleton" | "showsSurfaces" | "friends">, string> = {
  on: "Pet: a small animal that lives on the Dock and your windows, and tells you what your threads are doing.",
  kind: "Pet: which animal it is.",
  size: "Pet: how big it is.",
  followsCursor: "Pet: runs after the mouse pointer instead of wandering about by itself.",
  inCage: "Pet: they are all locked in a cage at the bottom of the screen until somebody opens it.",
  hears: "Pet: hears what the computer plays (never the microphone) and reacts to it. macOS asks the person once.",
  speaks: "Pet: now and then makes a soft sound, a meow or a moo, for some of what it says.",
};

export function petAppSettings(store: PetSettingsStore): AppSetting[] {
  return (Object.keys(DESCRIPTIONS) as (keyof typeof DESCRIPTIONS)[]).map((name) => {
    const { key, options } = PET_SETTINGS[name];
    return {
      key,
      description: DESCRIPTIONS[name],
      ...(options ? { type: "enum", options } : { type: "boolean" }),
      value: () => store.current[name],
      set: (value) => void store.save({ [name]: value }),
    };
  });
}
