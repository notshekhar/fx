/** oren's devices as the app runs them: iOS Simulators first, then Android. */
import { AndroidDevices } from "./android.js";
import { findAndroidTools } from "./androidSdk.js";
import { runText } from "./exec.js";
import { IosSimulators } from "./ios.js";
import { iosInput } from "./iosInput.js";
import { DeviceService } from "./service.js";

export { DeviceService } from "./service.js";

export interface DeviceServiceOptions {
  /** The environment the platform tools run in (the login shell's PATH). */
  readonly env: () => NodeJS.ProcessEnv;
  /** The built `oren-siminput` (native/siminput.m). */
  readonly simInputPath: string;
  /** The OS oren runs on; iOS Simulators exist only on macOS. Tests pin it. */
  readonly platform?: NodeJS.Platform;
}

export function createDeviceService(options: DeviceServiceOptions): DeviceService {
  let developerDir: Promise<string> | undefined;
  const input = iosInput({
    helperPath: options.simInputPath,
    env: options.env,
    // The Xcode `xcrun` uses; asked once, when the first tap needs it.
    developerDir: () => (developerDir ??= runText("xcode-select", ["-p"], { env: options.env() }).then((dir) => dir.trim())),
  });
  return new DeviceService([
    new IosSimulators({ env: options.env, input, ...(options.platform ? { platform: options.platform } : {}) }),
    new AndroidDevices({ env: options.env, tools: () => findAndroidTools(options.env()) }),
  ]);
}
