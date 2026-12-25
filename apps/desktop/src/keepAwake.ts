/**
 * Keeps the Mac awake while an agent works, so a turn keeps running after the
 * screen locks, and while another of the person's machines is connected to it.
 *
 * Locking doesn't stop oren; the system sleeping afterwards does. While any
 * thread is running, oren holds Electron's "prevent-app-suspension" blocker:
 * the screen still locks and the display still turns off, but the machine
 * doesn't idle-sleep. It is released once no turn runs and no machine is
 * connected, so an idle oren never keeps the Mac up. Closing the lid on battery still sleeps — macOS doesn't
 * let an app stop that.
 */

/** Electron's `powerSaveBlocker`, as much of it as this uses — the seam a test fakes. */
export interface PowerBlocker {
  start(type: "prevent-app-suspension"): number;
  stop(id: number): void;
}

/** A `session.status` notification's fields this reads. */
export interface SessionStatus {
  readonly sessionId: string;
  readonly change?: string;
  readonly running?: boolean;
}

export class KeepAwake {
  readonly #blocker: PowerBlocker;
  readonly #running = new Set<string>();
  #inUse = false;
  #blockId: number | null = null;

  constructor(blocker: PowerBlocker) {
    this.#blocker = blocker;
  }

  /** Follows every thread's running state; other status changes are ignored. */
  status({ sessionId, change, running }: SessionStatus): void {
    if (change !== "running" || running === undefined) return;
    if (running) this.#running.add(sessionId);
    else this.#running.delete(sessionId);
    this.#apply();
  }

  /** Whether another machine works on this one. */
  inUse(on: boolean): void {
    this.#inUse = on;
    this.#apply();
  }

  get holding(): boolean {
    return this.#blockId !== null;
  }

  #apply(): void {
    const wanted = this.#inUse || this.#running.size > 0;
    if (wanted && this.#blockId === null) this.#blockId = this.#blocker.start("prevent-app-suspension");
    if (!wanted && this.#blockId !== null) {
      this.#blocker.stop(this.#blockId);
      this.#blockId = null;
    }
  }
}
