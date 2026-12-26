/** What the shell tells the pet's page (apps/web src/pet/overlay), over one channel. Everything is in points from the page's top left. */
import type { PetSettings } from "./settings.js";
import type { PetSurface } from "./surfaces.js";
import type { PetNews, PetThreads } from "./threads.js";

export interface PetRoom {
  readonly width: number;
  readonly height: number;
  readonly surfaces: readonly PetSurface[];
}

export type PetMessage =
  | { readonly kind: "settings"; readonly settings: PetSettings }
  | { readonly kind: "room"; readonly room: PetRoom }
  | { readonly kind: "pointer"; readonly x: number; readonly y: number }
  /** A mouse button went down anywhere: 0 left, 1 right, 2 middle. */
  | { readonly kind: "tap"; readonly button: number }
  /** The wheel was turned anywhere, by this many points. */
  | { readonly kind: "wheel"; readonly by: number }
  | { readonly kind: "threads"; readonly threads: PetThreads }
  | { readonly kind: "news"; readonly news: PetNews }
  /** Nobody can see it: the screen is locked or the computer sleeps. */
  | { readonly kind: "rest"; readonly isResting: boolean };

export const PET_CHANNEL = "oren:pet.tell";
/** To every window: Settings → Pet follows changes made elsewhere. */
export const PET_SETTINGS_CHANNEL = "oren:pet.settingsChanged";
