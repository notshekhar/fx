/** Settings → Pet, kept in oren's settings table. The pet belongs to the computer it is seen on. */
import type { AppSetting } from "../core/settingsCatalog.js";
import type { Settings } from "../store/settings.js";

/** The animals the renderer can draw (apps/web src/pet/engine/animals.ts). */
export const PET_KINDS = [
  "black", "ginger", "siamese", "tuxedo", "calico", "british", "persian", "munchkin", "shiba", "corgi", "dachshund", "rabbit", "fox", "red-panda",
] as const;
export const PET_SIZES = ["small", "medium", "large"] as const;

export interface PetSettings {
  readonly on: boolean;
  readonly kind: (typeof PET_KINDS)[number];
  readonly size: (typeof PET_SIZES)[number];
  readonly followsCursor: boolean;
  /** Draws its bones too: for whoever works on it. A released oren never does. */
  readonly showsSkeleton: boolean;
}

interface PetSetting {
  readonly key: string;
  readonly default: boolean | string;
  /** What it can be, when it is not a switch. */
  readonly options?: readonly string[];
  readonly description: string;
}

const PET_SETTINGS: Record<keyof PetSettings, PetSetting> = {
  on: { key: "pet.on", default: false, description: "Pet: a small animal that lives on the Dock and your windows, and tells you what your threads are doing." },
  kind: { key: "pet.kind", default: "black", options: PET_KINDS, description: "Pet: which animal it is." },
  size: { key: "pet.size", default: "medium", options: PET_SIZES, description: "Pet: how big it is." },
  followsCursor: { key: "pet.followsCursor", default: false, description: "Pet: runs after the mouse pointer instead of wandering about by itself." },
  showsSkeleton: { key: "pet.showsSkeleton", default: false, description: "Pet: shows its skeleton." },
};
const NAMES = Object.keys(PET_SETTINGS) as (keyof PetSettings)[];

const fits = ({ default: usual, options }: PetSetting, value: unknown): boolean =>
  options ? typeof value === "string" && options.includes(value) : typeof value === typeof usual;

export class PetSettingsStore {
  readonly #settings: Settings;
  readonly #isDevBuild: boolean;
  readonly #listeners = new Set<(settings: PetSettings) => void>();

  constructor(settings: Settings, isDevBuild: boolean) {
    this.#settings = settings;
    this.#isDevBuild = isDevBuild;
  }

  get current(): PetSettings {
    const read = (name: keyof PetSettings): unknown => {
      const setting = PET_SETTINGS[name];
      const saved = this.#settings.get(setting.key);
      return fits(setting, saved) ? saved : setting.default;
    };
    const settings = Object.fromEntries(NAMES.map((name) => [name, read(name)])) as unknown as PetSettings;
    return { ...settings, showsSkeleton: this.#isDevBuild && settings.showsSkeleton };
  }

  /** Saves what changed; anything that is no pet setting, or cannot be one's value, is left out. */
  save(changes: Partial<Record<keyof PetSettings, unknown>>): PetSettings {
    for (const name of NAMES) {
      if (fits(PET_SETTINGS[name], changes[name])) this.#settings.set(PET_SETTINGS[name].key, changes[name]);
    }
    const { current } = this;
    for (const listener of this.#listeners) listener(current);
    return current;
  }

  onChange(listener: (settings: PetSettings) => void): void {
    this.#listeners.add(listener);
  }

  /** For oren's settings tools. */
  asAppSettings(): AppSetting[] {
    return NAMES.filter((name) => name !== "showsSkeleton").map((name) => {
      const { key, options, description } = PET_SETTINGS[name];
      return { key, description, ...(options ? { type: "enum", options } : { type: "boolean" }), value: () => this.current[name], set: (value) => void this.save({ [name]: value }) };
    });
  }
}
