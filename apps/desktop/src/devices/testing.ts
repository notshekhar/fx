/**
 * Fake platform tools for the device tests: shell scripts named `xcrun`,
 * `adb`, `emulator` and `oren-siminput` in a temp folder laid out like an
 * Android SDK. Each logs its arguments (or, for the helper, its command
 * lines) to `calls.log`, so a test asserts what oren actually ran.
 */
import { afterEach } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const IPHONE = "11111111-2222-3333-4444-555555555555";
export const IPAD = "AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE";

/** The smallest JPEG header imageSize reads: SOI, then a SOF0 segment with the size. */
export function jpegOf(width: number, height: number): Buffer {
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, 0, 0, 0, 0, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  sof.writeUInt16BE(height, 5);
  sof.writeUInt16BE(width, 7);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), sof, Buffer.from([0xff, 0xd9])]);
}

/** A PNG signature and IHDR chunk: all imageSize reads. */
export function pngOf(width: number, height: number): Buffer {
  const header = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(header, 0);
  header.writeUInt32BE(13, 8);
  header.write("IHDR", 12, "ascii");
  header.writeUInt32BE(width, 16);
  header.writeUInt32BE(height, 20);
  return header;
}

const SIMCTL_LIST = JSON.stringify({
  devices: {
    "com.apple.CoreSimulator.SimRuntime.iOS-26-5": [
      { udid: IPHONE, name: "iPhone 17", state: "Booted", isAvailable: true },
      { udid: IPAD, name: "iPad Air", state: "Shutdown", isAvailable: true },
    ],
    "com.apple.CoreSimulator.SimRuntime.watchOS-26-0": [{ udid: "W", name: "Apple Watch", state: "Shutdown", isAvailable: true }],
  },
});

const XCRUN = `#!/bin/sh
echo "xcrun $*" >> "$FAKE_DIR/calls.log"
case "$2" in
  help) exit 0 ;;
  list) cat "$FAKE_DIR/simctl-list.json" ;;
  io) cp "$FAKE_DIR/screen.jpg" "$6" ;;
  boot) [ "$3" = "${IPHONE}" ] && { echo "Unable to boot device in current state: Booted" >&2; exit 149; } ;;
  spawn) printf 'line one\\nline two\\nline three\\n' ;;
esac
exit 0
`;

const SIMINPUT = `#!/bin/sh
echo "siminput start $2" >> "$FAKE_DIR/calls.log"
echo ready
while read -r line; do
  echo "siminput $line" >> "$FAKE_DIR/calls.log"
  echo ok
done
`;

/** adb answers from files the fake emulator writes, so a booted AVD shows up. */
const ADB = `#!/bin/sh
echo "adb $*" >> "$FAKE_DIR/calls.log"
if [ "$1" = "devices" ]; then
  echo "List of devices attached"
  echo "emulator-5554          device product:sdk model:sdk_gphone64_arm64 transport_id:1"
  echo "R58M123ABC             device product:a54 model:SM_A546E transport_id:2"
  echo "ZX1OFFLINE             unauthorized transport_id:3"
  [ -f "$FAKE_DIR/booted-5556" ] && echo "emulator-5556          device product:sdk model:sdk_gphone64 transport_id:4"
  exit 0
fi
serial="$2"; shift 2
case "$*" in
  "emu avd name") [ "$serial" = "emulator-5556" ] && echo "Tablet_API_35" || echo "Pixel_8"; echo OK ;;
  "exec-out screencap -p") cat "$FAKE_DIR/screen.png" ;;
  "shell getprop ro.build.version.release") echo 15 ;;
  "shell getprop sys.boot_completed") echo 1 ;;
  "shell settings get system user_rotation") echo 1 ;;
  logcat*) printf 'a\\nb\\nc\\n' ;;
esac
exit 0
`;

const EMULATOR = `#!/bin/sh
echo "emulator $*" >> "$FAKE_DIR/calls.log"
if [ "$1" = "-list-avds" ]; then
  echo "INFO    | Storing crashdata in: /tmp/x"
  echo "Pixel_8"
  echo "Tablet_API_35"
  exit 0
fi
echo $$ > "$FAKE_DIR/emulator.pid"
touch "$FAKE_DIR/booted-5556"
trap 'rm -f "$FAKE_DIR/booted-5556"; exit 0' TERM
while true; do sleep 0.05; done
`;

export interface FakeTools {
  readonly dir: string;
  readonly bin: string;
  readonly sdk: string;
  readonly simInput: string;
  readonly env: () => NodeJS.ProcessEnv;
  /** Every line the fakes logged, in order. */
  calls(): string[];
}

function script(path: string, body: string): void {
  writeFileSync(path, body);
  chmodSync(path, 0o755);
}

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

export function fakeTools(screen = { width: 600, height: 1200 }): FakeTools {
  const dir = mkdtempSync(join(tmpdir(), "oren-devices-"));
  made.push(dir);
  const bin = join(dir, "bin");
  const sdk = join(dir, "sdk");
  for (const folder of [bin, join(sdk, "platform-tools"), join(sdk, "emulator")]) mkdirSync(folder, { recursive: true });
  script(join(bin, "xcrun"), XCRUN);
  script(join(bin, "oren-siminput"), SIMINPUT);
  script(join(bin, "xcode-select"), "#!/bin/sh\necho /Fake/Xcode.app/Contents/Developer\n");
  script(join(sdk, "platform-tools", "adb"), ADB);
  script(join(sdk, "emulator", "emulator"), EMULATOR);
  writeFileSync(join(dir, "simctl-list.json"), SIMCTL_LIST);
  writeFileSync(join(dir, "screen.jpg"), jpegOf(screen.width, screen.height));
  writeFileSync(join(dir, "screen.png"), pngOf(screen.width, screen.height));
  writeFileSync(join(dir, "calls.log"), "");
  const env = { ...process.env, HOME: dir, PATH: `${bin}:${process.env["PATH"] ?? ""}`, FAKE_DIR: dir, ANDROID_HOME: sdk, ANDROID_SDK_ROOT: "" };
  return {
    dir,
    bin,
    sdk,
    simInput: join(bin, "oren-siminput"),
    env: () => env,
    calls: () => readFileSync(join(dir, "calls.log"), "utf8").split("\n").filter(Boolean),
  };
}
