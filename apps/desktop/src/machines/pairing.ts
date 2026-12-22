/**
 * Letting another machine in: six digits this one shows, typed there.
 *
 * The code is only ever swapped for a long random token, one per device.
 * Six digits alone would fall to guessing, so a code works once, for five
 * minutes, and a few wrong guesses cancel it.
 */
import { createHash, randomBytes, randomInt } from "node:crypto";

/** Long enough to walk to the other machine and type it. */
export const CODE_TTL_MS = 5 * 60_000;
export const CODE_MAX_FAILURES = 5;

export interface PairingCode {
  readonly code: string;
  readonly expiresAt: number;
}

export class PairingCodes {
  readonly #now: () => number;
  #code: PairingCode | null = null;
  #failures = 0;

  constructor(now: () => number = Date.now) {
    this.#now = now;
  }

  /** A fresh code; it replaces the last, so there is only ever one to guess at. */
  issue(): PairingCode {
    this.#code = { code: String(randomInt(0, 1_000_000)).padStart(6, "0"), expiresAt: this.#now() + CODE_TTL_MS };
    this.#failures = 0;
    return this.#code;
  }

  get current(): PairingCode | null {
    if (this.#code && this.#code.expiresAt <= this.#now()) this.#code = null;
    return this.#code;
  }

  cancel(): void {
    this.#code = null;
  }

  /** Spends the code if `typed` is it ("123 456" and "123-456" too). */
  redeem(typed: string): boolean {
    const current = this.current;
    if (!current) return false;
    if (typed.replace(/[\s-]/g, "") === current.code) {
      this.#code = null;
      return true;
    }
    this.#failures += 1;
    if (this.#failures >= CODE_MAX_FAILURES) this.#code = null;
    return false;
  }
}

export function newDeviceToken(): string {
  return randomBytes(32).toString("hex");
}

/** Tokens are kept as hashes: a copied database lets nobody in. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
