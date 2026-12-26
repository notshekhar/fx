/** The animals to pick from. A coat says how a body is coloured. */
import { type Body, CAT, DOG, bodyWith } from "./bodies";
import { type Vec, during } from "./vectors";

/** Which of the coat's inks a mark is painted with. */
export const DARK = 0;
export const LIGHT = 1;
export const EXTRA = 2;

/** Something painted on the fur: a cone with round ends, in the head's or the body's own directions. */
export interface Mark {
  readonly from: Vec;
  readonly to: Vec;
  readonly wide: number;
  readonly narrow?: number;
  readonly ink?: typeof DARK | typeof LIGHT | typeof EXTRA;
  /** On the other side too. */
  readonly both?: boolean;
  /** How soft its edge is, below 1. */
  readonly soft?: number;
  /** Also on what is turned away from you, for ears, which are thin. */
  readonly isAlways?: boolean;
}

/** Tones go from -1, the light ink, over 0, the base, to 1, the dark one. */
export interface Coat {
  readonly base: string;
  readonly dark: string;
  readonly light?: string;
  readonly extra?: string;
  /** Where one part of the body covers another. */
  readonly crease: string;
  readonly eye: string;
  readonly glow: string;
  readonly rim?: string;
  readonly lid: string;
  readonly nose: string;
  readonly snout?: number;
  /** One tone, or one for each ear. */
  readonly ears?: number | readonly [number, number];
  readonly legs?: number;
  readonly paws?: number;
  readonly tail?: (bone: number) => number;
  /** `[ahead, up, side]` from the middle of the skull. */
  readonly onHead?: readonly Mark[];
  /** `[along, up, side]`: along the spine from the hips, 0, to the chest, 1; the others in cm. */
  readonly onBody?: readonly Mark[];
}

export type PetKind = "black" | "ginger" | "siamese" | "tuxedo" | "calico" | "british" | "persian" | "munchkin" | "shiba" | "corgi" | "dachshund" | "rabbit" | "fox" | "red-panda";

export interface Animal {
  readonly id: PetKind;
  readonly name: string;
  readonly body: Body;
  readonly coat: Coat;
}

const LID = "#33211a";

/** Tabby stripes: over the back on both sides, and three on the forehead. */
const TABBY = {
  onBody: [0.02, 0.3, 0.58, 0.86].map((part): Mark => ({ from: [part, 4.3, 1], to: [part + 0.03, 1.4, 4.1], wide: 0.85, narrow: 0.25, both: true })),
  onHead: [-1.7, 0, 1.7].map((side): Mark => ({ from: [1.9, 5.5, side], to: [4.6, 3.4, side * 0.75], wide: 0.6, narrow: 0.25 })),
  tail: (i: number) => (i % 4 > 1 ? 1 : 0),
};

/** A white front: from under the chin down the chest. */
const BIB: Mark = { from: [1.3, 2.2, 0], to: [1.25, -2.2, 0], wide: 2.3, narrow: 2, ink: LIGHT, soft: 0.5 };

/** A light muzzle: `[ahead, down]` is where it sits. */
const muzzle = (ahead: number, down: number, wide: number): Mark => ({ from: [ahead, -down, -wide * 0.55], to: [ahead, -down, wide * 0.55], wide, ink: LIGHT, soft: 0.25 });

export const ANIMALS: readonly Animal[] = [
  { id: "black", name: "Black", body: bodyWith(CAT), coat: { base: "#0c0c0d", dark: "#0c0c0d", crease: "#4b4b4e", eye: "#eeb32b", glow: "#ffd76a", lid: "#eeb32b", nose: "#2b2426" } },
  { id: "ginger", name: "Ginger", body: bodyWith(CAT), coat: { base: "#ec953f", dark: "#c2651d", light: "#fbe3c4", crease: "#a9551a", eye: "#8fbf4a", glow: "#c9e57f", rim: "#4a2712", lid: LID, nose: "#c2566a", paws: -0.9, ...TABBY, onHead: [...TABBY.onHead, muzzle(5.4, 2.2, 1.7)] } },
  {
    id: "siamese", name: "Siamese",
    body: bodyWith(CAT, { thigh: 4.3, shin: 4.2, girth: 0.9, thickLegs: 0.86, paw: 1.65, cheeks: 0.8, ear: { tip: [-0.5, 7.4, 2.2], wide: 3.2 }, tail: { bone: 1.7, size: [1.3, 1.15, 1, 0.7] } }),
    coat: { base: "#e9dac2", dark: "#4a3730", crease: "#a08a70", eye: "#4fa3f0", glow: "#a9d8ff", rim: "#2a1d19", lid: "#efe2cd", nose: "#231815", snout: 1, ears: 1, legs: 1, paws: 1, tail: (i: number) => during(i, -1, 4), onHead: [{ from: [4.8, 1.4, 0], to: [5, -1.5, 0], wide: 1.9, narrow: 3.3, soft: 0.9 }] },
  },
  {
    id: "tuxedo", name: "Tuxedo", body: bodyWith(CAT),
    coat: { base: "#17181b", dark: "#17181b", light: "#f6f4ef", crease: "#56575c", eye: "#74c365", glow: "#c0ee9c", rim: "#08080a", lid: "#9adb86", nose: "#d98a96", snout: -1, paws: -1, tail: (i: number) => -during(i, 9, 10.5), onHead: [{ from: [5.4, 1.6, 0], to: [5.4, -1.6, 0], wide: 0.7, narrow: 2.2, ink: LIGHT }], onBody: [BIB] },
  },
  {
    id: "calico", name: "Calico", body: bodyWith(CAT, { tail: { size: [1.7, 1.8, 1.7, 1.2] } }),
    coat: { base: "#f7f3ea", dark: "#2b2727", extra: "#e58a37", crease: "#b9ac97", eye: "#d9a02c", glow: "#ffdc7a", rim: "#33231c", lid: LID, nose: "#e08c98", ears: [1, 0], tail: (i: number) => (i < 4 ? 0 : 1), onHead: [{ from: [0.8, 5, -3.4], to: [3.4, 2.4, -3.6], wide: 2.9, narrow: 2.4 }, { from: [-0.4, 9, 4.4], to: [2.6, 2.8, 3.8], wide: 2.5, narrow: 2.9, ink: EXTRA }], onBody: [{ from: [0.1, 3.2, 1.6], to: [0.35, 1, 3.4], wide: 2.7, narrow: 2, ink: EXTRA, both: true }, { from: [0.75, 3.6, 1.4], to: [0.8, 1.6, 3.2], wide: 2.1, narrow: 1.5, both: true }] },
  },
  {
    id: "british", name: "British",
    body: bodyWith(CAT, { girth: 1.16, thickLegs: 1.14, paw: 2, skull: 6.5, cheeks: 1.45, thigh: 3.6, shin: 3.5, ear: { base: [-0.4, 4, 4.4], tip: [-0.3, 4.4, 1.5], wide: 2.9, narrow: 0.8 }, eye: { wide: 2.15, tall: 2.25, apart: 0.54 }, tail: { bone: 1.3, size: [2, 2.1, 1.9, 1.5] } }),
    coat: { base: "#8792a1", dark: "#667080", light: "#a7b1be", crease: "#5b6472", eye: "#e08a2c", glow: "#ffc266", rim: "#2f343c", lid: "#2f343c", nose: "#4d5561", snout: -0.6 },
  },
  {
    id: "persian", name: "Persian",
    body: bodyWith(CAT, { girth: 1.2, ruff: 1.5, thickLegs: 1.25, paw: 2.05, skull: 6.3, cheeks: 1.75, thigh: 3.1, shin: 3, ear: { base: [-0.4, 4, 4.5], tip: [-0.2, 3.7, 1.6], wide: 2.7, narrow: 1 }, snout: { from: [4, -1.5], to: [4, -1.7], wide: 2.6, narrow: 2.6 }, tail: { bone: 1.35, size: [2.1, 3, 3.3, 2.1], fluffs: 0.6 } }),
    coat: { base: "#f4efe6", dark: "#dccfb9", light: "#ffffff", crease: "#c3b59c", eye: "#5aa9e8", glow: "#b5e0ff", rim: "#5b4a3c", lid: "#5b4a3c", nose: "#e8a0a8", ears: 0.5, tail: (i: number) => 0.5 * during(i, 5, 11), onBody: [{ ...BIB, wide: 3, narrow: 2.6 }] },
  },
  {
    id: "munchkin", name: "Munchkin",
    body: bodyWith(CAT, { thigh: 2.3, shin: 2.2, foot: 1.2, spine: 11, girth: 1.02, skull: 6.2, cheeks: 1.2, eye: { wide: 2.2, tall: 2.45 } }),
    coat: { base: "#cfae86", dark: "#8d6742", light: "#f6e9d5", crease: "#8f7150", eye: "#6fb98a", glow: "#bdf0c6", rim: "#3a281a", lid: LID, nose: "#c9727c", paws: -1, ...TABBY, onHead: [...TABBY.onHead, muzzle(5.4, 2.2, 1.8)] },
  },
  {
    id: "shiba", name: "Shiba",
    body: bodyWith(DOG, { ruff: 1.15, cheeks: 1.35, ear: { base: [-0.2, 3.7, 3.4], tip: [0.2, 4.4, 0.8], wide: 2.3, narrow: 0.7, blend: 1.2 }, tail: { bone: 1.25, size: [1.9, 2.5, 2.6, 1.7], shape: [1, 2.6, 5], keeps: 0.93, fluffs: 0, wags: true, curls: true } }),
    coat: { base: "#e09a52", dark: "#b86f2c", light: "#fbf0df", crease: "#a4632a", eye: "#4a2c1a", glow: "#8a5a36", rim: "#23130b", lid: LID, nose: "#1d1614", snout: -1, paws: -1, tail: (i: number) => -0.9 * during(i, 6, 11), onHead: [{ from: [3.4, -2.6, 3.6], to: [1.6, -3, 5], wide: 2.3, narrow: 1.9, ink: LIGHT, both: true }, muzzle(5.8, 2.6, 2), { from: [5, 2.9, 1.9], to: [5, 3, 2.3], wide: 0.75, ink: LIGHT, both: true }] },
  },
  {
    id: "corgi", name: "Corgi",
    body: bodyWith(DOG, { thigh: 2.3, shin: 2.2, foot: 1.2, spine: 13, girth: 1.08, ruff: 1.15, cheeks: 1.2, ear: { base: [-0.3, 3.5, 3.6], tip: [0, 6.6, 1.7], wide: 2.8, narrow: 1.1, blend: 1.2 }, tail: { bone: 0.28, size: [2.1, 2.3, 1.9], shape: [0.9, 1.2, 1.4], keeps: 0.9, fluffs: 0, wags: true } }),
    coat: { base: "#dd8f45", dark: "#a9632a", light: "#fffaf1", crease: "#a4632a", eye: "#4a2c1a", glow: "#8a5a36", rim: "#23130b", lid: LID, nose: "#1d1614", snout: -1, paws: -1, onHead: [{ from: [3.2, 5, 0], to: [5.6, -0.6, 0], wide: 0.7, narrow: 2, ink: LIGHT }] },
  },
  {
    id: "dachshund", name: "Dachshund",
    body: bodyWith(DOG, { thigh: 2.1, shin: 2, foot: 1.2, spine: 16, girth: 0.9, thickLegs: 0.86, skull: 5.2, cheeks: 0.8, ear: { base: [-0.8, 2.6, 4], tip: [0.3, -6.2, 1.7], wide: 1.7, narrow: 2.4, blend: 0.6 }, eye: { down: -0.2 }, snout: { from: [3, -2], to: [7.6, -3.4], wide: 2.7, narrow: 1.5 }, tail: { bone: 1.15, size: [1.3, 1.1, 0.8, 0.5], shape: [0.5, 0.7, 1.4], keeps: 0.75, fluffs: 0, wags: true } }),
    coat: { base: "#5a3423", dark: "#3c2015", light: "#c98547", crease: "#a0694a", eye: "#3a2113", glow: "#8f5d38", rim: "#160c07", lid: "#e2a873", nose: "#120c0a", ears: 1, snout: -0.8, legs: -1, paws: -1, onHead: [muzzle(6, 3.4, 1.7), { from: [4.4, 3.8, 1.8], to: [4.4, 3.8, 2.1], wide: 0.65, ink: LIGHT, both: true }] },
  },
  {
    id: "rabbit", name: "Rabbit",
    body: bodyWith(CAT, { spine: 9.6, thigh: 3.2, shin: 3.1, girth: 1.08, thickLegs: 1.05, skull: 5.6, cheeks: 1.1, voice: "sniff", hops: true, never: ["knead", "chaseTail", "trot"], ear: { base: [-0.8, 3.9, 2], tip: [-1.4, 11.5, 1.3], wide: 1.7, narrow: 1.35, blend: 0.9 }, snout: { from: [3.6, -1.9], to: [3.8, -2.1], wide: 2.4, narrow: 2.4 }, eye: { wide: 1.7, tall: 1.95, apart: 0.72, down: 0, slit: false }, tail: { bone: 0.14, size: [2.5, 2.7, 2.5], shape: [0.8, 1, 1.2], keeps: 1, fluffs: 0 } }),
    coat: { base: "#d8c6b2", dark: "#a68c74", light: "#fdf9f3", crease: "#a48d76", eye: "#4b2d1f", glow: "#93654a", rim: "#2b1911", lid: LID, nose: "#d98a92", snout: -1, paws: -0.8, tail: () => -1, onHead: [{ from: [-0.3, 7.4, 2.7], to: [-1, 13.2, 3.3], wide: 0.75, narrow: 0.55, ink: EXTRA, both: true, isAlways: true }, muzzle(5.2, 2.3, 1.6)], extra: "#eab6ae", onBody: [BIB] },
  },
  {
    id: "fox", name: "Fox",
    body: bodyWith(DOG, { spine: 12, thigh: 4.1, shin: 4.1, girth: 0.94, ruff: 1.2, thickLegs: 0.88, paw: 1.65, cheeks: 1.4, skull: 5.6, voice: "yip", pants: false, never: ["knead"], eye: { slit: true, wide: 1.5, tall: 1.6 }, ear: { base: [-0.3, 3.5, 3.7], tip: [-0.3, 7, 1.6], wide: 2.9, narrow: 0.5, blend: 1.2 }, snout: { from: [3.2, -1.7], to: [7.6, -2.6], wide: 2.7, narrow: 1.1 }, tail: { bone: 1.75, size: [1.4, 2.9, 3.6, 2.9, 0.9], shape: [0.35, 0.05, 0.5], keeps: 0.6, fluffs: 0.4, wags: false } }),
    coat: { base: "#e2702a", dark: "#2a1d1b", light: "#fdf6ec", crease: "#a34a17", eye: "#e9a63a", glow: "#ffd98a", rim: "#2a1710", lid: LID, nose: "#18110f", snout: -0.9, legs: 1, paws: 1, ears: 0.15, tail: (i: number) => -during(i, 7, 9), onHead: [{ from: [3, -2.9, 3.4], to: [0.8, -2.8, 5.4], wide: 2.3, narrow: 1.6, ink: LIGHT, both: true }, muzzle(6, 2.9, 1.7), { from: [-0.6, 9.4, 5], to: [-0.6, 11, 5.4], wide: 1.4, narrow: 1, both: true }] },
  },
  {
    id: "red-panda", name: "Red panda",
    body: bodyWith(CAT, { girth: 1.1, ruff: 1.15, thigh: 3.3, shin: 3.2, thickLegs: 1.1, cheeks: 1.6, skull: 5.9, voice: "huff", never: ["knead"], eye: { wide: 1.4, tall: 1.55, slit: false, apart: 0.48 }, ear: { base: [-0.2, 3.7, 4.5], tip: [0, 3.2, 1.3], wide: 2.4, narrow: 1.5, blend: 1 }, snout: { from: [3.9, -1.8], to: [5, -2.1], wide: 2.5, narrow: 2 }, tail: { bone: 1.65, size: [1.9, 2.9, 3, 2.7, 1.7], shape: [0.35, 0.15, 0.6], keeps: 0.5, fluffs: 0.4 } }),
    coat: { base: "#b4552a", dark: "#2c1a16", light: "#fbeede", extra: "#e8a468", crease: "#7c3516", eye: "#2b1a13", glow: "#6b4632", rim: "#160c09", lid: LID, nose: "#17100e", snout: -1, legs: 1, paws: 1, ears: -0.9, tail: (i: number) => (i % 4 > 1 ? -0.55 : 0), onHead: [{ from: [3.2, -2, 3.8], to: [1.4, -2.2, 5.6], wide: 2.2, narrow: 1.6, ink: LIGHT, both: true }, { from: [4.8, 2.9, 2.2], to: [4.4, 3, 3.2], wide: 0.9, ink: LIGHT, both: true }, muzzle(5.4, 2.3, 1.8), { from: [4.8, -1.4, 3.1], to: [3.2, -4, 4], wide: 0.4, narrow: 0.75, both: true, soft: 0.15 }] },
  },
];

export const DEFAULT_PET: PetKind = "black";

const BY_ID = new Map(ANIMALS.map((animal) => [animal.id, animal]));
export const animalOf = (kind: PetKind): Animal => BY_ID.get(kind)!;
export const bodyOf = ({ kind }: { readonly kind: PetKind }): Body => animalOf(kind).body;
