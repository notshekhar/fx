/** Looks at something every so often, more often while it changes, and tells only what changed. */
export interface WatchOptions<T> {
  readonly read: () => T;
  readonly onChange: (value: T) => void;
  /** Milliseconds between two looks. */
  readonly every: number;
  /** And while it changes, until it has been the same for a while. */
  readonly everyWhileMoving?: number;
}

const STILL_AFTER_LOOKS = 20;

export class Watch<T> {
  readonly #options: WatchOptions<T>;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #told: string | null = null;
  #sameFor = STILL_AFTER_LOOKS;

  constructor(options: WatchOptions<T>) {
    this.#options = options;
  }

  start(): void {
    if (this.#timer === null) this.look();
  }

  stop(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
    this.#told = null;
  }

  /** Now, not only when it is time. */
  look(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    const { read, onChange, every, everyWhileMoving = every } = this.#options;
    const value = read();
    const seen = JSON.stringify(value);
    this.#sameFor = seen === this.#told ? this.#sameFor + 1 : 0;
    this.#timer = setTimeout(() => this.look(), this.#sameFor < STILL_AFTER_LOOKS ? everyWhileMoving : every);
    if (seen === this.#told) return;
    this.#told = seen;
    onChange(value);
  }
}
