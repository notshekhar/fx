/**
 * The agents' device tools over MCP, as an agent calls them, against fake
 * `xcrun` and `oren-siminput` processes: a screenshot comes back as an image,
 * and taps land where the agent pointed in it.
 */
import { describe, expect, test } from "bun:test";

import { createDeviceService } from "../../devices/index.js";
import { fakeTools, IPHONE } from "../../devices/testing.js";
import { McpSession } from "../protocol.js";
import { deviceTools } from "./devices.js";

const INFO = { name: "oren", version: "0", instructions: "" };

function session() {
  const tools = fakeTools({ width: 600, height: 1200 });
  const devices = createDeviceService({ env: tools.env, simInputPath: tools.simInput, platform: "darwin" });
  const used: Array<[string, string]> = [];
  const list = deviceTools(devices, (sessionId, deviceId) => used.push([sessionId, deviceId]));
  const mcp = new McpSession(() => list, { sessionId: "thread-1" }, INFO);
  let id = 0;
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const response = await mcp.handle({ jsonrpc: "2.0", id: ++id, method: "tools/call", params: { name, arguments: args } });
    return (response as { result: { content: Array<Record<string, string>>; isError?: boolean } }).result;
  };
  return { tools, devices, used, call };
}

describe("device tools", () => {
  test("device_screenshot answers with the image and its size", async () => {
    const { call, devices, used } = session();
    const result = await call("device_screenshot", { device: IPHONE });
    expect(result.content[0]).toEqual({ type: "text", text: `Screenshot of ${IPHONE}, 600×1200 pixels.` });
    expect(result.content[1]).toMatchObject({ type: "image", mimeType: "image/jpeg" });
    expect(Buffer.from(result.content[1]!["data"]!, "base64").subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    expect(used).toEqual([["thread-1", IPHONE]]);
    devices.close();
  });

  test("device_tap takes the screenshot's pixels; with no device named it uses the running one", async () => {
    const { call, devices, tools } = session();
    await call("device_screenshot");
    expect(await call("device_tap", { x: 300, y: 300 })).toEqual({ content: [{ type: "text", text: "Tapped (300, 300)." }] });
    devices.close();
    expect(tools.calls()).toContain("siminput down 0.5000 0.2500");
  });

  test("a point outside the screenshot is an error the agent reads", async () => {
    const { call, devices } = session();
    await call("device_screenshot", { device: IPHONE });
    const result = await call("device_tap", { device: IPHONE, x: 700, y: 10 });
    expect(result.isError).toBe(true);
    expect(result.content[0]!["text"]).toContain("outside the 600×1200 screenshot");
    devices.close();
  });

  test("device_list shows every platform's devices", async () => {
    const { call } = session();
    const listing = JSON.parse((await call("device_list")).content[0]!["text"]!);
    expect(listing.devices.map((device: { id: string }) => device.id)).toContain("emulator-5554");
    expect(listing.platforms.ios).toEqual({ available: true });
  });
});
