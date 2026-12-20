/** Automation's test helpers: a clock the test moves, and waiting for runs to settle. */
import type { Clock } from "./scheduler.js";

export class FakeClock implements Clock {
  time: number;
  readonly timers: { callback: () => void; at: number }[] = [];

  constructor(start: number) {
    this.time = start;
  }

  now(): number {
    return this.time;
  }

  setTimeout(callback: () => void, ms: number): unknown {
    const timer = { callback, at: this.time + ms };
    this.timers.push(timer);
    return timer;
  }

  clearTimeout(handle: unknown): void {
    const index = this.timers.indexOf(handle as (typeof this.timers)[number]);
    if (index >= 0) this.timers.splice(index, 1);
  }

  /** Moves time on and fires every timer that came due. */
  advance(ms: number): void {
    this.time += ms;
    for (const timer of this.timers.filter((candidate) => candidate.at <= this.time)) {
      this.clearTimeout(timer);
      timer.callback();
    }
  }
}

/** Lets turns end and settle: their status, then automation's check a tick later. */
export async function settle(rounds = 5): Promise<void> {
  for (let round = 0; round < rounds; round++) await new Promise((resolve) => setImmediate(resolve));
}
