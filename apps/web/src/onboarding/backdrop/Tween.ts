/** Moves a look's numbers over time. A new move starts from wherever the last one had got to. */
import { LOOK_KEYS, type Look, type LookKey } from "./looks";

interface Move {
  readonly from: number;
  readonly to: number;
  readonly startedAt: number;
  readonly seconds: number;
  readonly ease: Ease;
}

export type Ease = (part: number) => number;

export const glide: Ease = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
export const land: Ease = (x) => 1 - (1 - x) ** 4;
/** Waits, then moves: for what must not show until the rest has nearly arrived. */
export const late: Ease = (x) => x ** 7;
export const steady: Ease = (x) => x;
/** A hand painting: quick through the middle, slowing at the end. */
export const stroke: Ease = (x) => 1 - (1 - x ** 1.25) ** 2.1;

export class Tween {
  readonly #moves: Record<LookKey, Move>;

  constructor(start: Look) {
    this.#moves = Object.fromEntries(
      LOOK_KEYS.map((key) => [key, { from: start[key], to: start[key], startedAt: 0, seconds: 0, ease: glide }]),
    ) as Record<LookKey, Move>;
  }

  to(look: Partial<Look>, seconds: number, now: number, ease: Ease = glide): void {
    for (const key of LOOK_KEYS) {
      const to = look[key];
      if (to === undefined) continue;
      this.#moves[key] = { from: this.at(key, now), to, startedAt: now, seconds, ease };
    }
  }

  at(key: LookKey, now: number): number {
    const { from, to, startedAt, seconds, ease } = this.#moves[key];
    const part = seconds === 0 ? 1 : Math.min(1, Math.max(0, (now - startedAt) / seconds));
    return from + (to - from) * ease(part);
  }
}
