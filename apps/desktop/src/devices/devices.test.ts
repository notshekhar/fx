/**
 * Devices end to end against fake `xcrun`, `adb`, `emulator` and
 * `oren-siminput` processes (testing.ts): what oren lists, and the exact
 * commands it runs for each action.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { createDeviceService } from "./index.js";
import { fakeTools, IPAD, IPHONE } from "./testing.js";

function serviceFor(tools = fakeTools()) {
  return { tools, devices: createDeviceService({ env: tools.env, simInputPath: tools.simInput, platform: "darwin" }) };
}

describe("listing", () => {
  test("lists iOS simulators (not watchOS) and Android devices, with stopped AVDs", async () => {
    const { devices } = serviceFor();
    const { devices: list, platforms } = await devices.listing();
    expect(platforms).toEqual({ ios: { available: true }, android: { available: true } });
    expect(list).toEqual([
      { id: IPHONE, name: "iPhone 17", platform: "ios", kind: "simulator", state: "booted", os: "iOS 26.5" },
      { id: IPAD, name: "iPad Air", platform: "ios", kind: "simulator", state: "shutdown", os: "iOS 26.5" },
      { id: "emulator-5554", name: "Pixel 8", platform: "android", kind: "emulator", state: "booted", os: "Android 15" },
      { id: "R58M123ABC", name: "SM A546E", platform: "android", kind: "physical", state: "booted", os: "Android 15" },
      { id: "avd:Tablet_API_35", name: "Tablet API 35", platform: "android", kind: "emulator", state: "shutdown", os: "" },
    ]);
  });

  test("a platform whose tools are missing says why instead of listing", async () => {
    const tools = fakeTools();
    // A PATH with nothing on it: neither xcrun nor adb is found.
    const env = { ...tools.env(), ANDROID_HOME: join(tools.dir, "nowhere"), PATH: join(tools.dir, "empty") };
    const devices = createDeviceService({ env: () => env, simInputPath: tools.simInput, platform: "darwin" });
    const { platforms, devices: list } = await devices.listing();
    expect(platforms.android?.available).toBe(false);
    expect(platforms.android?.reason).toContain("Android SDK");
    expect(platforms.ios?.available).toBe(false);
    expect(list).toEqual([]);
  });
});

describe("iOS", () => {
  test("a screenshot is simctl's JPEG, with its pixel size read from it", async () => {
    const { devices, tools } = serviceFor(fakeTools({ width: 1206, height: 2622 }));
    const shot = await devices.screenshot(IPHONE);
    expect(shot).toMatchObject({ mimeType: "image/jpeg", width: 1206, height: 2622 });
    expect(tools.calls().some((line) => line.startsWith(`xcrun simctl io ${IPHONE} screenshot --type=jpeg /`))).toBe(true);
  });

  test("taps, swipes, keys and buttons go to one oren-siminput per simulator, in order", async () => {
    const { devices, tools } = serviceFor();
    await devices.tap(IPHONE, { x: 0.5, y: 0.25 });
    await devices.swipe(IPHONE, { x: 0.9, y: 0.5 }, { x: 0.1, y: 0.5 }, 250);
    await devices.type(IPHONE, "Hi!\n");
    await devices.button(IPHONE, "home");
    devices.close();
    expect(tools.calls().filter((line) => line.startsWith("siminput"))).toEqual([
      `siminput start ${IPHONE}`,
      "siminput down 0.5000 0.2500",
      "siminput up 0.5000 0.2500",
      "siminput swipe 0.9000 0.5000 0.1000 0.5000 250",
      "siminput key 11 shift",
      "siminput key 12",
      "siminput key 30 shift",
      "siminput key 40",
      "siminput button home",
    ]);
  });

  test("booting a booted simulator is not an error", async () => {
    const { devices, tools } = serviceFor();
    expect(await devices.boot(IPHONE)).toBe(IPHONE);
    expect(await devices.boot(IPAD)).toBe(IPAD);
    expect(tools.calls()).toContain(`xcrun simctl boot ${IPAD}`);
  });

  test("Android-only buttons and characters a US keyboard lacks are refused with a reason", async () => {
    const { devices } = serviceFor();
    await expect(devices.button(IPHONE, "back")).rejects.toThrow("no back button");
    await expect(devices.type(IPHONE, "é")).rejects.toThrow("US-keyboard");
    await expect(devices.rotate(IPHONE)).rejects.toThrow("not supported");
  });

  test("logs, URLs and installs run the matching simctl commands", async () => {
    const { devices, tools } = serviceFor();
    expect(await devices.logs(IPHONE, 2)).toBe("line two\nline three");
    await devices.openUrl(IPHONE, "exp://127.0.0.1:8081");
    await devices.install(IPHONE, "/tmp/My.app");
    expect(tools.calls()).toEqual(
      expect.arrayContaining([
        `xcrun simctl spawn ${IPHONE} log show --last 20s --style compact`,
        `xcrun simctl openurl ${IPHONE} exp://127.0.0.1:8081`,
        `xcrun simctl install ${IPHONE} /tmp/My.app`,
      ]),
    );
  });
});

describe("Android", () => {
  test("a tap is scaled to pixels by the screenshot's size", async () => {
    const { devices, tools } = serviceFor(fakeTools({ width: 1080, height: 2400 }));
    await devices.tap("emulator-5554", { x: 0.5, y: 0.25 });
    await devices.swipe("emulator-5554", { x: 0.5, y: 0.8 }, { x: 0.5, y: 0.2 }, 300);
    const calls = tools.calls();
    expect(calls).toContain("adb -s emulator-5554 exec-out screencap -p");
    expect(calls).toContain("adb -s emulator-5554 shell input tap 540 600");
    expect(calls).toContain("adb -s emulator-5554 shell input swipe 540 1920 540 480 300");
  });

  test("text goes through input text, quoted for the device shell; Return and Delete are key presses", async () => {
    const { devices, tools } = serviceFor();
    await devices.type("R58M123ABC", "it's me\n\b");
    expect(tools.calls().filter((line) => line.includes("input"))).toEqual([
      "adb -s R58M123ABC shell input text 'it'\\''s%sme'",
      "adb -s R58M123ABC shell input keyevent 66",
      "adb -s R58M123ABC shell input keyevent 67",
    ]);
  });

  test("buttons, rotation, logs, URLs and installs", async () => {
    const { devices, tools } = serviceFor();
    await devices.button("emulator-5554", "recents");
    await devices.rotate("emulator-5554");
    expect(await devices.logs("emulator-5554", 2)).toBe("b\nc");
    await devices.openUrl("emulator-5554", "https://example.com/?a=1&b=2");
    await devices.install("emulator-5554", "/tmp/app.apk");
    expect(tools.calls()).toEqual(
      expect.arrayContaining([
        "adb -s emulator-5554 shell input keyevent 187",
        "adb -s emulator-5554 shell settings put system user_rotation 2",
        "adb -s emulator-5554 logcat -d -t 2",
        "adb -s emulator-5554 shell am start -a android.intent.action.VIEW -d 'https://example.com/?a=1&b=2'",
        "adb -s emulator-5554 install -r /tmp/app.apk",
      ]),
    );
  });

  test("booting an AVD starts the emulator headless, and closing oren stops it", async () => {
    const { devices, tools } = serviceFor();
    expect(await devices.boot("avd:Tablet_API_35")).toBe("emulator-5556");
    expect(tools.calls()).toContain("emulator -avd Tablet_API_35 -no-window -no-audio -no-boot-anim");
    const pid = Number(readFileSync(join(tools.dir, "emulator.pid"), "utf8"));
    expect(() => process.kill(pid, 0)).not.toThrow();
    devices.close();
    for (let tries = 0; tries < 40 && existsSync(join(tools.dir, "booted-5556")); tries++) await sleep(25);
    expect(() => process.kill(pid, 0)).toThrow();
  });
});

describe("choosing a device", () => {
  test("a call naming no device uses the running one last used", async () => {
    const { devices } = serviceFor();
    expect(await devices.resolve(undefined)).toBe(IPHONE);
    await devices.tap("emulator-5554", { x: 0.1, y: 0.1 });
    expect(await devices.resolve(undefined)).toBe("emulator-5554");
  });
});
