/**
 * Starting an Android emulator (an AVD) headless, as t3code does, and waiting
 * until Android has finished booting. oren owns the emulators it starts: they
 * are stopped when oren quits, like every other process oren starts.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

/** A cold emulator boot takes a minute or two; past three minutes something is wrong. */
const BOOT_TIMEOUT_MS = 180_000;
const BOOT_POLL_MS = 1_000;

export interface EmulatorHost {
  /** The serials adb sees running, with the AVD each runs (null for phones). */
  running(): Promise<ReadonlyArray<{ serial: string; avd: string | null }>>;
  /** Whether Android on `serial` reports `sys.boot_completed`. */
  booted(serial: string): Promise<boolean>;
}

export class AndroidEmulators {
  readonly #children = new Map<string, ChildProcess>();
  readonly #emulator: () => string | null;
  readonly #env: () => NodeJS.ProcessEnv;
  readonly #bootTimeoutMs: number;

  constructor(emulator: () => string | null, env: () => NodeJS.ProcessEnv, bootTimeoutMs = BOOT_TIMEOUT_MS) {
    this.#emulator = emulator;
    this.#env = env;
    this.#bootTimeoutMs = bootTimeoutMs;
  }

  /** Starts `avd` and resolves with its adb serial once Android has booted. */
  async start(avd: string, host: EmulatorHost): Promise<string> {
    const emulator = this.#emulator();
    if (!emulator) throw new Error("The Android Emulator is not installed. Add it in Android Studio's SDK Manager.");
    const already = (await host.running()).find((device) => device.avd === avd);
    if (!already) this.#launch(emulator, avd);
    const deadline = Date.now() + this.#bootTimeoutMs;
    while (Date.now() < deadline) {
      const serial = already?.serial ?? (await host.running()).find((device) => device.avd === avd)?.serial;
      if (serial && (await host.booted(serial).catch(() => false))) return serial;
      if (!already && !this.#children.has(avd)) throw new Error(`the emulator for ${avd} exited while booting`);
      await sleep(BOOT_POLL_MS);
    }
    throw new Error(`${avd} did not finish booting in ${Math.round(this.#bootTimeoutMs / 1000)} s`);
  }

  /** Stops the emulator oren started for `avd`; false when oren didn't start it. */
  stop(avd: string): boolean {
    const child = this.#children.get(avd);
    if (!child) return false;
    child.kill();
    this.#children.delete(avd);
    return true;
  }

  stopAll(): void {
    for (const avd of [...this.#children.keys()]) this.stop(avd);
  }

  #launch(emulator: string, avd: string): void {
    const child = spawn(emulator, ["-avd", avd, "-no-window", "-no-audio", "-no-boot-anim"], {
      env: this.#env(),
      stdio: "ignore",
    });
    this.#children.set(avd, child);
    const forget = () => {
      if (this.#children.get(avd) === child) this.#children.delete(avd);
    };
    child.on("exit", forget);
    child.on("error", forget);
  }
}
