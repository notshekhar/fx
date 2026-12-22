/**
 * The Device panel's RPCs through oren core, as the renderer calls them, with
 * fake `xcrun`/`oren-siminput` underneath (devices/testing.ts).
 */
import { describe, expect, test } from "bun:test";

import { createDeviceService } from "../devices/index.js";
import { fakeTools, IPHONE } from "../devices/testing.js";
import { harness, replyScript } from "./testing.js";

function coreWithDevices() {
  const tools = fakeTools({ width: 300, height: 600 });
  const devices = createDeviceService({ env: tools.env, simInputPath: tools.simInput, platform: "darwin" });
  const { core } = harness(replyScript, undefined, { devices });
  return { core, devices, tools };
}

describe("device RPCs", () => {
  test("device.screenshot is a data URL the panel draws, with the screen's size", async () => {
    const { core, devices } = coreWithDevices();
    const frame = (await core.call("device.screenshot", { id: IPHONE })) as { dataUrl: string; width: number; height: number };
    expect(frame.dataUrl).toStartWith("data:image/jpeg;base64,/9j/");
    expect([frame.width, frame.height]).toEqual([300, 600]);
    devices.close();
    await core.stop();
  });

  test("device.tap and device.swipe take fractions of the screen; anything else is refused", async () => {
    const { core, devices, tools } = coreWithDevices();
    await core.call("device.tap", { id: IPHONE, x: 0.25, y: 0.75 });
    await core.call("device.swipe", { id: IPHONE, x1: 0.5, y1: 0.9, x2: 0.5, y2: 0.1 });
    await expect(core.call("device.tap", { id: IPHONE, x: 120, y: 40 })).rejects.toThrow("x must be a number from 0 to 1");
    devices.close();
    expect(tools.calls().filter((line) => line.startsWith("siminput "))).toEqual([
      `siminput start ${IPHONE}`,
      "siminput down 0.2500 0.7500",
      "siminput up 0.2500 0.7500",
      "siminput swipe 0.5000 0.9000 0.5000 0.1000 300",
    ]);
    await core.stop();
  });

  test("device.button names a hardware button the device has", async () => {
    const { core, devices } = coreWithDevices();
    await expect(core.call("device.button", { id: IPHONE, button: "power" })).rejects.toThrow("button must be one of");
    await expect(core.call("device.button", { id: IPHONE, button: "back" })).rejects.toThrow("no back button");
    devices.close();
    await core.stop();
  });
});
