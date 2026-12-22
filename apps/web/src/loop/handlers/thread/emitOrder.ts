function isoFromMicros(micros: number): string {
  const base = new Date(Math.floor(micros / 1000)).toISOString();
  return `${base.slice(0, -1)}${String(micros % 1000).padStart(3, "0")}Z`;
}

/**
 * Timestamps that preserve the order things were emitted in.
 *
 * The terminal has no ordering problem: it appends one block per event to a
 * single list, so the transcript IS the stream. This app has to hand back the
 * contract's three separate arrays — messages, activities, plans — which the
 * timeline merges by sorting on `createdAt` alone. Aggregating into those
 * buckets and stamping each from its source timestamp loses the interleaving
 * outright: loop stamps every part of one assistant message with the entry's
 * single `ts`, and a live turn has only the moment it began. Both collapse to
 * "the whole answer, then every tool it called".
 *
 * So the walk is single-pass and this hands out a strictly increasing stamp at
 * each emit — no earlier than the source's own time, always after the previous
 * block. Sorting then reproduces the walk exactly. ISO 8601 allows the extra
 * precision and string comparison still orders it correctly.
 */
export class EmitOrder {
  #lastMicros = 0;

  next(epochMs: number): string {
    const micros = Math.max(Math.floor(epochMs) * 1000, this.#lastMicros + 1);
    this.#lastMicros = micros;
    return isoFromMicros(micros);
  }

  /** The stamp last handed out, for anything that must not sort before it. */
  current(): string {
    return isoFromMicros(this.#lastMicros);
  }

  /** Where the counter stands, so a fold can skip a message it reuses. */
  get micros(): number {
    return this.#lastMicros;
  }

  set micros(micros: number) {
    this.#lastMicros = micros;
  }
}
