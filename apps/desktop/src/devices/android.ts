/**
 * Android emulators and phones over `adb`: `exec-out screencap` for the
 * screen, `input` for taps, swipes, text and keys, `logcat` for logs. AVDs
 * that aren't running are listed from `emulator -list-avds` and started
 * headless (androidEmulators.ts).
 *
 * `input` takes pixels in the screen's current orientation, so a point is
 * scaled by the newest screenshot's size, which already reflects rotation.
 */
import { AndroidEmulators } from "./androidEmulators.js";
import type { AndroidTools } from "./androidSdk.js";
import { lastLines, runCommand, runText } from "./exec.js";
import { imageSize, type PixelSize } from "./imageSize.js";
import {
  isSimulatorUdid,
  type Device,
  type DeviceBackend,
  type DeviceButton,
  type PlatformStatus,
  type ScreenPoint,
  type Screenshot,
} from "./types.js";

export interface AndroidOptions {
  /** Read when a tool runs: the login-shell PATH is resolved lazily. */
  readonly env: () => NodeJS.ProcessEnv;
  readonly tools: () => AndroidTools;
  /** How long an AVD may take to boot; tests shorten it. */
  readonly bootTimeoutMs?: number;
}

const AVD_PREFIX = "avd:";

const KEYCODES: Record<DeviceButton, number> = {
  home: 3,
  back: 4,
  recents: 187,
  lock: 26,
  volume_up: 24,
  volume_down: 25,
  siri: 219,
};
const KEYCODE_ENTER = 66;
const KEYCODE_DEL = 67;

export interface AdbDevice {
  readonly serial: string;
  readonly state: string;
  readonly model: string;
}

/** `adb devices -l`: "emulator-5554  device product:sdk model:sdk_gphone64_arm64 …". */
export function parseAdbDevices(text: string): AdbDevice[] {
  return text
    .split("\n")
    .slice(1)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [serial = "", state = ""] = line.split(/\s+/);
      const model = /\bmodel:(\S+)/.exec(line)?.[1]?.replaceAll("_", " ") ?? serial;
      return { serial, state, model };
    });
}

/** Quotes one word for the device's `sh`, which `adb shell` hands its arguments to. */
export function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

/** `input text` reads `%s` as a space and stops at a real one. */
function inputText(text: string): string {
  return shellQuote(text.replaceAll(" ", "%s"));
}

export class AndroidDevices implements DeviceBackend {
  readonly platform = "android" as const;
  readonly #options: AndroidOptions;
  readonly #emulators: AndroidEmulators;
  readonly #screenSizes = new Map<string, PixelSize>();

  constructor(options: AndroidOptions) {
    this.#options = options;
    this.#emulators = new AndroidEmulators(() => options.tools().emulator, options.env, options.bootTimeoutMs);
  }

  async status(): Promise<PlatformStatus> {
    const tools = this.#options.tools();
    if (tools.adb) return { available: true };
    if (tools.root) {
      return { available: false, reason: `Android SDK Platform-Tools are missing from ${tools.root}. Install them in Android Studio's SDK Manager.` };
    }
    return { available: false, reason: "Android SDK was not found. Install it with Android Studio or set ANDROID_HOME to your SDK directory." };
  }

  owns(id: string): boolean {
    return id.startsWith(AVD_PREFIX) || !isSimulatorUdid(id);
  }

  async list(): Promise<Device[]> {
    const running = await this.#running();
    const devices: Device[] = await Promise.all(
      running.map(async ({ serial, avd, model }) => ({
        id: serial,
        name: avd?.replaceAll("_", " ") ?? model,
        platform: "android" as const,
        kind: avd === null ? ("physical" as const) : ("emulator" as const),
        state: "booted" as const,
        os: await this.#osVersion(serial),
      })),
    );
    const runningAvds = new Set(running.map((device) => device.avd));
    const stopped = (await this.#avds())
      .filter((avd) => !runningAvds.has(avd))
      .map((avd) => ({
        id: `${AVD_PREFIX}${avd}`,
        name: avd.replaceAll("_", " "),
        platform: "android" as const,
        kind: "emulator" as const,
        state: "shutdown" as const,
        os: "",
      }));
    return [...devices, ...stopped];
  }

  async boot(id: string): Promise<string> {
    if (!id.startsWith(AVD_PREFIX)) return id;
    return this.#emulators.start(id.slice(AVD_PREFIX.length), {
      running: () => this.#running(),
      booted: async (serial) => (await this.#shell(serial, ["getprop", "sys.boot_completed"])).trim() === "1",
    });
  }

  async shutdown(id: string): Promise<void> {
    if (id.startsWith(AVD_PREFIX)) return;
    const avd = await this.#avdName(id);
    if (avd === null) throw new Error("a phone can't be powered off from oren");
    if (!this.#emulators.stop(avd)) await this.#adb(["-s", id, "emu", "kill"]);
    this.#screenSizes.delete(id);
  }

  async screenshot(id: string): Promise<Screenshot> {
    const data = await runCommand(this.#adbPath(), ["-s", id, "exec-out", "screencap", "-p"], { env: this.#options.env() });
    const size = imageSize(data);
    this.#screenSizes.set(id, size);
    return { data, mimeType: "image/png", ...size };
  }

  async tap(id: string, point: ScreenPoint): Promise<void> {
    const { x, y } = await this.#pixels(id, point);
    await this.#shell(id, ["input", "tap", String(x), String(y)]);
  }

  async swipe(id: string, from: ScreenPoint, to: ScreenPoint, durationMs: number): Promise<void> {
    const start = await this.#pixels(id, from);
    const end = await this.#pixels(id, to);
    await this.#shell(id, ["input", "swipe", ...[start.x, start.y, end.x, end.y, Math.round(durationMs)].map(String)]);
  }

  async type(id: string, text: string): Promise<void> {
    // Return and Delete are key presses; everything between them is one `input text`.
    for (const part of text.split(/([\n\b])/)) {
      if (part === "\n") await this.#key(id, KEYCODE_ENTER);
      else if (part === "\b") await this.#key(id, KEYCODE_DEL);
      else if (part) await this.#shell(id, ["input", "text", inputText(part)]);
    }
  }

  async button(id: string, button: DeviceButton): Promise<void> {
    await this.#key(id, KEYCODES[button]);
  }

  async rotate(id: string): Promise<void> {
    const current = Number.parseInt((await this.#shell(id, ["settings", "get", "system", "user_rotation"])).trim(), 10) || 0;
    await this.#shell(id, ["settings", "put", "system", "accelerometer_rotation", "0"]);
    await this.#shell(id, ["settings", "put", "system", "user_rotation", String((current + 1) % 4)]);
  }

  async logs(id: string, lines: number): Promise<string> {
    return lastLines(await this.#adb(["-s", id, "logcat", "-d", "-t", String(lines)]), lines);
  }

  async openUrl(id: string, url: string): Promise<void> {
    await this.#shell(id, ["am", "start", "-a", "android.intent.action.VIEW", "-d", shellQuote(url)]);
  }

  async install(id: string, path: string): Promise<void> {
    await this.#adb(["-s", id, "install", "-r", path]);
  }

  close(): void {
    this.#emulators.stopAll();
  }

  async #running(): Promise<Array<AdbDevice & { avd: string | null }>> {
    const ready = parseAdbDevices(await this.#adb(["devices", "-l"])).filter((device) => device.state === "device");
    return Promise.all(ready.map(async (device) => ({ ...device, avd: await this.#avdName(device.serial) })));
  }

  /** The AVD an emulator runs; null for a phone. */
  async #avdName(serial: string): Promise<string | null> {
    if (!serial.startsWith("emulator-")) return null;
    const answer = await this.#adb(["-s", serial, "emu", "avd", "name"]).catch(() => "");
    return answer.split("\n")[0]?.trim() || serial;
  }

  async #avds(): Promise<string[]> {
    const emulator = this.#options.tools().emulator;
    if (!emulator) return [];
    const text = await runText(emulator, ["-list-avds"], { env: this.#options.env() }).catch(() => "");
    // The emulator prints its own warnings (lines starting "INFO", "WARNING") before the names.
    return text
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !/^(INFO|WARNING|ERROR)\b/.test(line));
  }

  async #osVersion(serial: string): Promise<string> {
    const release = (await this.#shell(serial, ["getprop", "ro.build.version.release"]).catch(() => "")).trim();
    return release ? `Android ${release}` : "";
  }

  async #pixels(id: string, point: ScreenPoint): Promise<{ x: number; y: number }> {
    const size = this.#screenSizes.get(id) ?? (await this.screenshot(id));
    return { x: Math.round(point.x * size.width), y: Math.round(point.y * size.height) };
  }

  #key(id: string, keycode: number): Promise<string> {
    return this.#shell(id, ["input", "keyevent", String(keycode)]);
  }

  #shell(serial: string, args: readonly string[]): Promise<string> {
    return this.#adb(["-s", serial, "shell", ...args]);
  }

  #adb(args: readonly string[]): Promise<string> {
    return runText(this.#adbPath(), args, { env: this.#options.env() });
  }

  #adbPath(): string {
    const adb = this.#options.tools().adb;
    if (!adb) throw new Error("adb was not found: install Android SDK Platform-Tools");
    return adb;
  }
}
