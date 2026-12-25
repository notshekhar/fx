/**
 * Everything the backdrop can be told, as plain numbers, and the looks the
 * page moves between. Lengths are parts of the window's height, from its centre, y up.
 */
export const LOOK_KEYS = [
  /** The spark's fall. */
  "spark",
  /** How far space has spread over the desktop. */
  "space",
  /** 0: a pool of space with soft edges. 1: drawn together into a window. */
  "open",
  /** Space thins out, for oren to show behind it. */
  "melt",
  /** 1: it melts through a blue day, not straight from night: oren behind it is bright. */
  "day",
  /** How much of the dots is seen. */
  "dots",
  /** How far the dots have come from the planet to be the "o". */
  "made",
  /** How far they have flown from the "o" to be oren. */
  "flown",
  /** How much of the ring is gone, now that it is dots. */
  "gone",
  /** How fast we travel through the stars. */
  "pace",
  /** How much of the ring is painted. */
  "paint",
  /** 0: the icon's brush stroke. 1: a planet's ring. */
  "whole",
  "x",
  "y",
  /** The planet's radius; the ring is measured from it. */
  "radius",
  /** 1: the ring seen face on, as in the icon. Near 0: edge on. */
  "squash",
  "roll",
  /** How far the planet has appeared inside its ring. */
  "planet",
  "sunX",
  "sunY",
  "sunZ",
  /** How much of the Milky Way and its stars is seen. */
  "stars",
  /** The northern lights over the horizon. */
  "aurora",
  /** 1: the ring and the moons may pass out of space, over the bare desktop. */
  "loose",
  /** The sun breaking over the planet's edge. */
  "dawn",
] as const;

export type LookKey = (typeof LOOK_KEYS)[number];
export type Look = Readonly<Record<LookKey, number>>;

export const NOTHING: Look = {
  spark: 0, space: 0, open: 0, melt: 0, day: 0, dots: 0, made: 0, flown: 0, gone: 0, pace: 1, paint: 0, whole: 0,
  x: 0, y: 0, radius: 0.074, squash: 1, roll: 0, planet: 0,
  sunX: -0.6, sunY: 0.45, sunZ: 0.66, stars: 0, aurora: 0, loose: 1, dawn: 0,
};

/** The whole planet, its ring tipped over. */
export const WORLD: Partial<Look> = {
  spark: 0, space: 1, whole: 1, planet: 1, stars: 1.25,
  x: 0, y: 0.13, radius: 0.27, squash: 0.28, roll: -0.38,
};

/** Low over the horizon, the last of the day on the air. */
export const THIN_AIR: Partial<Look> = {
  y: -1.2, radius: 1.1, squash: 0.16, roll: -0.12, stars: 0.95,
  sunX: -0.62, sunY: 0.72, sunZ: 0.12,
};

/** The same horizon after dark: only stars, northern lights, and the flowers that glow. */
export const NIGHT: Partial<Look> = {
  y: -1.24, radius: 1.1, stars: 1.35, aurora: 1, sunX: 0.1, sunY: 0.42, sunZ: -0.9,
};

export const DAWN: Partial<Look> = {
  y: -1.28, radius: 1.16, stars: 0.9, aurora: 0, dawn: 1, sunX: 0.02, sunY: 0.94, sunZ: -0.3,
};

/** In the window's top right corner, its ring reaching out past the frame. The ring is the download's progress. */
export const SETUP: Partial<Look> = {
  spark: 0, space: 1, x: 0.5, y: 0.3, radius: 0.165, squash: 0.3, roll: -0.3, planet: 1, whole: 1,
  stars: 1.2, aurora: 0, dawn: 0, sunX: -0.62, sunY: 0.5, sunZ: 0.6,
};
