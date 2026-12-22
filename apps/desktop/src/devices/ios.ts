/**
 * iOS Simulators: `xcrun simctl` for the device's life, screenshots, URLs and
 * installs; `oren-siminput` (iosInput.ts) for touches, buttons and keys, which
 * simctl has none of.
 *
 * Screenshots are polled for the live view: a warm `simctl io screenshot`
 * takes ~80-160 ms (MEASURED, Xcode 26.5, iPhone 17), 6-10 frames a second.
 * Reading the IOSurface directly, as Simulator.app does, was tried: its
 * `framebufferSurface` stays nil outside Simulator.app (MEASURED).
 */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { lastLines, runText } from "./exec.js";
import { imageSize } from "./imageSize.js";
import type { IosInput } from "./iosInput.js";
import { keyPressesFor } from "./iosKeys.js";
import {
  isSimulatorUdid,
  UnsupportedOnDevice,
  type Device,
  type DeviceBackend,
  type DeviceButton,
  type PlatformStatus,
  type ScreenPoint,
  type Screenshot,
} from "./types.js";

export interface IosOptions {
  /** Read when a tool runs: the login-shell PATH is resolved lazily. */
  readonly env: () => NodeJS.ProcessEnv;
  readonly input: IosInput;
  readonly platform?: NodeJS.Platform;
}

/**
 * How much of the system log `logs` reads back; the newest lines are kept.
 * The unified log is busy: 20 s is ~2,800 lines and reads in ~1.3 s, where
 * 2 min took 11 s (MEASURED, booted iPhone 17).
 */
const LOG_WINDOW = "20s";

/** The Simulator's hardware buttons oren-siminput can press. */
const IOS_BUTTONS: Partial<Record<DeviceButton, string>> = { home: "home", lock: "lock", siri: "siri" };

interface SimctlDevice {
  readonly udid: string;
  readonly name: string;
  readonly state: string;
  readonly isAvailable?: boolean;
}

/** "com.apple.CoreSimulator.SimRuntime.iOS-26-5" → "iOS 26.5"; null for watchOS, tvOS, visionOS. */
function iosRuntimeName(runtime: string): string | null {
  const match = /SimRuntime\.iOS-(\d+)-(\d+)$/.exec(runtime);
  return match ? `iOS ${match[1]}.${match[2]}` : null;
}

export function parseSimctlList(json: string): Device[] {
  const { devices } = JSON.parse(json) as { devices: Record<string, SimctlDevice[]> };
  return Object.entries(devices).flatMap(([runtime, list]) => {
    const os = iosRuntimeName(runtime);
    if (!os) return [];
    return list
      .filter((device) => device.isAvailable !== false)
      .map((device) => ({
        id: device.udid,
        name: device.name,
        platform: "ios" as const,
        kind: "simulator" as const,
        state: device.state === "Booted" ? ("booted" as const) : ("shutdown" as const),
        os,
      }));
  });
}

const fmt = (value: number) => value.toFixed(4);

export class IosSimulators implements DeviceBackend {
  readonly platform = "ios" as const;
  readonly #options: IosOptions;

  constructor(options: IosOptions) {
    this.#options = options;
  }

  async status(): Promise<PlatformStatus> {
    if ((this.#options.platform ?? process.platform) !== "darwin") {
      return { available: false, reason: "iOS Simulators need macOS with Xcode." };
    }
    try {
      await this.#simctl(["help"]);
      return { available: true };
    } catch {
      return { available: false, reason: "Xcode was not found. Install Xcode from the App Store to use iOS Simulators." };
    }
  }

  owns(id: string): boolean {
    return isSimulatorUdid(id);
  }

  async list(): Promise<Device[]> {
    return parseSimctlList(await this.#simctl(["list", "devices", "available", "--json"]));
  }

  /**
   * `simctl boot` returns once the device is Booted (~2.4 s, MEASURED); the
   * home screen finishes drawing in the live view after that. `simctl
   * bootstatus -b` is not waited on: on a booted device it can hang for
   * minutes (MEASURED, Xcode 26.5).
   */
  async boot(id: string): Promise<string> {
    await this.#simctl(["boot", id]).catch((error: Error) => {
      // Booting a booted simulator is not a failure: it is where we wanted to be.
      if (!/current state: Booted/i.test(error.message)) throw error;
    });
    return id;
  }

  async shutdown(id: string): Promise<void> {
    this.#options.input.close(id);
    await this.#simctl(["shutdown", id]);
  }

  /**
   * Through a temp file: `simctl io screenshot -` is documented as stdout but
   * writes a file named "-" in the working folder when stdout is a pipe
   * (MEASURED, Xcode 26.5).
   */
  async screenshot(id: string): Promise<Screenshot> {
    const folder = await mkdtemp(join(tmpdir(), "oren-simshot-"));
    try {
      const file = join(folder, "screen.jpg");
      await this.#simctl(["io", id, "screenshot", "--type=jpeg", file]);
      const data = await readFile(file);
      return { data, mimeType: "image/jpeg", ...imageSize(data) };
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  async tap(id: string, point: ScreenPoint): Promise<void> {
    await this.#input(id, `down ${fmt(point.x)} ${fmt(point.y)}`);
    await this.#input(id, `up ${fmt(point.x)} ${fmt(point.y)}`);
  }

  async swipe(id: string, from: ScreenPoint, to: ScreenPoint, durationMs: number): Promise<void> {
    await this.#input(id, `swipe ${fmt(from.x)} ${fmt(from.y)} ${fmt(to.x)} ${fmt(to.y)} ${Math.round(durationMs)}`);
  }

  async type(id: string, text: string): Promise<void> {
    for (const press of keyPressesFor(text)) await this.#input(id, `key ${press.usage}${press.shift ? " shift" : ""}`);
  }

  async button(id: string, button: DeviceButton): Promise<void> {
    const name = IOS_BUTTONS[button];
    if (!name) throw new UnsupportedOnDevice(`iOS Simulators have no ${button} button`);
    await this.#input(id, `button ${name}`);
  }

  async rotate(): Promise<void> {
    throw new UnsupportedOnDevice("rotating an iOS Simulator is not supported yet");
  }

  async logs(id: string, lines: number): Promise<string> {
    const text = await this.#simctl(["spawn", id, "log", "show", "--last", LOG_WINDOW, "--style", "compact"]);
    return lastLines(text, lines);
  }

  async openUrl(id: string, url: string): Promise<void> {
    await this.#simctl(["openurl", id, url]);
  }

  async install(id: string, path: string): Promise<void> {
    await this.#simctl(["install", id, path]);
  }

  close(): void {
    this.#options.input.close();
  }

  #simctl(args: readonly string[]): Promise<string> {
    return runText("xcrun", ["simctl", ...args], { env: this.#options.env() });
  }

  #input(id: string, command: string): Promise<void> {
    return this.#options.input.send(id, command);
  }
}
