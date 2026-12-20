/**
 * What the Device panel and the agents' `device_*` tools work with: iOS
 * Simulators, Android emulators and Android phones, behind one interface per
 * platform (ios.ts, android.ts) so each is tested with a fake `xcrun`/`adb`.
 */

export type DevicePlatform = "ios" | "android";
export type DeviceKind = "simulator" | "emulator" | "physical";
export type DeviceState = "booted" | "shutdown";

export interface Device {
  /** A simulator's UDID, an adb serial, or `avd:<name>` for an emulator that isn't running. */
  readonly id: string;
  readonly name: string;
  readonly platform: DevicePlatform;
  readonly kind: DeviceKind;
  readonly state: DeviceState;
  /** "iOS 26.5", "Android 15"; empty when unknown. */
  readonly os: string;
}

/** One picture of a device's screen, at its full pixel size. */
export interface Screenshot {
  readonly data: Buffer;
  readonly mimeType: "image/jpeg" | "image/png";
  readonly width: number;
  readonly height: number;
}

/** A swipe at about the speed of a deliberate finger flick, when the caller gives none. */
export const DEFAULT_SWIPE_MS = 300;

/** A point on the screen as a fraction of its width and height (0..1). */
export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export const DEVICE_BUTTONS = ["home", "back", "recents", "lock", "volume_up", "volume_down", "siri"] as const;
export type DeviceButton = (typeof DEVICE_BUTTONS)[number];

export function parseDeviceButton(value: unknown): DeviceButton {
  if (typeof value === "string" && (DEVICE_BUTTONS as readonly string[]).includes(value)) return value as DeviceButton;
  throw new Error(`button must be one of ${DEVICE_BUTTONS.join(", ")}`);
}

/** Whether a platform can be used on this machine, and why not. */
export interface PlatformStatus {
  readonly available: boolean;
  readonly reason?: string;
}

/** One platform's devices. Every call names its device by `Device.id`. */
export interface DeviceBackend {
  readonly platform: DevicePlatform;
  status(): Promise<PlatformStatus>;
  /** True when the id is one of this platform's (by its shape, without listing). */
  owns(id: string): boolean;
  list(): Promise<Device[]>;
  /** Starts the device; returns the id it runs under (an AVD becomes an adb serial). */
  boot(id: string): Promise<string>;
  shutdown(id: string): Promise<void>;
  screenshot(id: string): Promise<Screenshot>;
  tap(id: string, point: ScreenPoint): Promise<void>;
  swipe(id: string, from: ScreenPoint, to: ScreenPoint, durationMs: number): Promise<void>;
  /** Types text into the focused field; "\n" is Return and "\b" is Delete. */
  type(id: string, text: string): Promise<void>;
  button(id: string, button: DeviceButton): Promise<void>;
  /** Turns the screen a quarter turn. */
  rotate(id: string): Promise<void>;
  /** The newest `lines` lines of the device's system log. */
  logs(id: string, lines: number): Promise<string>;
  openUrl(id: string, url: string): Promise<void>;
  /** Installs an app: an iOS `.app` folder or an Android `.apk`. */
  install(id: string, path: string): Promise<void>;
  /** Stops every helper process this backend started. */
  close(): void;
}

/** The error a backend throws for something its platform cannot do. */
export class UnsupportedOnDevice extends Error {}

const SIMULATOR_UDID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i;

/** iOS Simulators are named by UDID; every other id is an adb serial or an AVD. */
export function isSimulatorUdid(id: string): boolean {
  return SIMULATOR_UDID.test(id);
}
