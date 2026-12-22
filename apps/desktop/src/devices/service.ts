/**
 * Every device oren can show, across platforms: the Device panel's RPCs and the
 * agents' `device_*` tools both go through here. Each call is routed to the
 * backend whose ids it matches (a simulator UDID, or an adb serial / AVD).
 */
import type {
  Device,
  DeviceBackend,
  DeviceButton,
  DevicePlatform,
  PlatformStatus,
  ScreenPoint,
  Screenshot,
} from "./types.js";

export interface DeviceListing {
  readonly devices: readonly Device[];
  readonly platforms: Readonly<Partial<Record<DevicePlatform, PlatformStatus>>>;
}

export class DeviceService {
  readonly #backends: readonly DeviceBackend[];
  /** The device last used, so a tool call that names none picks the one the person sees. */
  #lastUsed: string | null = null;

  constructor(backends: readonly DeviceBackend[]) {
    this.#backends = backends;
  }

  /** Every platform's devices; a platform that can't be used says why instead. */
  async listing(): Promise<DeviceListing> {
    const results = await Promise.all(this.#backends.map((backend) => this.#listOne(backend)));
    return {
      devices: results.flatMap((result) => result.devices),
      platforms: Object.fromEntries(results.map((result) => [result.platform, result.status])),
    };
  }

  /** The device a call is about: the one named, else the running one the person used last. */
  async resolve(id: string | undefined): Promise<string> {
    if (id) return this.#use(id);
    const booted = (await this.listing()).devices.filter((device) => device.state === "booted");
    const pick = booted.find((device) => device.id === this.#lastUsed) ?? booted[0];
    if (!pick) throw new Error("No device is running. Boot one with device_boot (device_list shows them), or open the Device panel.");
    return this.#use(pick.id);
  }

  async boot(id: string): Promise<string> {
    return this.#use(await this.#owner(id).boot(id));
  }

  shutdown(id: string): Promise<void> {
    if (this.#lastUsed === id) this.#lastUsed = null;
    return this.#owner(id).shutdown(id);
  }

  screenshot(id: string): Promise<Screenshot> {
    return this.#owner(id).screenshot(id);
  }

  tap(id: string, point: ScreenPoint): Promise<void> {
    return this.#owner(this.#use(id)).tap(id, point);
  }

  swipe(id: string, from: ScreenPoint, to: ScreenPoint, durationMs: number): Promise<void> {
    return this.#owner(this.#use(id)).swipe(id, from, to, durationMs);
  }

  type(id: string, text: string): Promise<void> {
    return this.#owner(this.#use(id)).type(id, text);
  }

  button(id: string, button: DeviceButton): Promise<void> {
    return this.#owner(this.#use(id)).button(id, button);
  }

  rotate(id: string): Promise<void> {
    return this.#owner(this.#use(id)).rotate(id);
  }

  logs(id: string, lines: number): Promise<string> {
    return this.#owner(id).logs(id, lines);
  }

  openUrl(id: string, url: string): Promise<void> {
    return this.#owner(this.#use(id)).openUrl(id, url);
  }

  install(id: string, path: string): Promise<void> {
    return this.#owner(id).install(id, path);
  }

  /** Stops every helper and emulator oren started. */
  close(): void {
    for (const backend of this.#backends) backend.close();
  }

  #use(id: string): string {
    this.#lastUsed = id;
    return id;
  }

  #owner(id: string): DeviceBackend {
    const backend = this.#backends.find((candidate) => candidate.owns(id));
    if (!backend) throw new Error(`no device ${id}`);
    return backend;
  }

  async #listOne(backend: DeviceBackend): Promise<{ platform: DevicePlatform; status: PlatformStatus; devices: Device[] }> {
    const status = await backend.status();
    if (!status.available) return { platform: backend.platform, status, devices: [] };
    try {
      return { platform: backend.platform, status, devices: await backend.list() };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return { platform: backend.platform, status: { available: false, reason }, devices: [] };
    }
  }
}
