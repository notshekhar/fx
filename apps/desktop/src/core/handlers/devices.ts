/**
 * The Device panel: list, boot and stop devices, stream the screen as
 * screenshots, and pass on taps, swipes, keys and buttons. Points arrive as
 * fractions of the screen (0..1), whatever size the panel draws it at.
 */
import type { DeviceService } from "../../devices/service.js";
import { DEFAULT_SWIPE_MS, parseDeviceButton, type ScreenPoint } from "../../devices/types.js";
import { requireString, type HandlerTable, type Params } from "./table.js";
const DEFAULT_LOG_LINES = 500;

function fraction(params: Params, key: string): number {
  const value = params[key];
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(`${key} must be a number from 0 to 1`);
  }
  return value;
}

function point(params: Params, xKey: string, yKey: string): ScreenPoint {
  return { x: fraction(params, xKey), y: fraction(params, yKey) };
}

function positiveNumber(params: Params, key: string, fallback: number): number {
  const value = params[key];
  return typeof value === "number" && value > 0 ? value : fallback;
}

export function deviceHandlers(devices: DeviceService): HandlerTable {
  const id = (params: Params) => requireString(params, "id");
  return {
    "device.list": () => devices.listing(),
    "device.boot": async (params) => ({ id: await devices.boot(id(params)) }),
    "device.shutdown": async (params) => {
      await devices.shutdown(id(params));
      return { ok: true };
    },
    "device.screenshot": async (params) => {
      const shot = await devices.screenshot(id(params));
      return { dataUrl: `data:${shot.mimeType};base64,${shot.data.toString("base64")}`, width: shot.width, height: shot.height };
    },
    "device.tap": (params) => devices.tap(id(params), point(params, "x", "y")),
    "device.swipe": (params) =>
      devices.swipe(id(params), point(params, "x1", "y1"), point(params, "x2", "y2"), positiveNumber(params, "durationMs", DEFAULT_SWIPE_MS)),
    "device.type": (params) => devices.type(id(params), requireString(params, "text")),
    "device.button": (params) => devices.button(id(params), parseDeviceButton(params["button"])),
    "device.rotate": (params) => devices.rotate(id(params)),
    "device.logs": async (params) => ({ text: await devices.logs(id(params), positiveNumber(params, "lines", DEFAULT_LOG_LINES)) }),
    "device.openUrl": (params) => devices.openUrl(id(params), requireString(params, "url")),
  };
}
