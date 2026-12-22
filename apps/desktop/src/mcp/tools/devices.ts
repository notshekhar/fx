/**
 * oren's device tools: agents see and drive the iOS Simulators, Android
 * emulators and phones the Device panel shows. Coordinates are pixels of the
 * newest `device_screenshot` image (devices/agentScreen.ts).
 */
import { optionalString, requireString } from "../../core/handlers/table.js";
import { AgentScreens } from "../../devices/agentScreen.js";
import type { DeviceService } from "../../devices/service.js";
import { DEFAULT_SWIPE_MS, DEVICE_BUTTONS, parseDeviceButton } from "../../devices/types.js";
import { textResult, type OrenTool, type JsonSchema, type ToolContext, type ToolResult } from "../protocol.js";

/** Tells the renderer an agent used a device, so the thread's Device panel shows it. */
export type DeviceUsed = (sessionId: string, deviceId: string) => void;

const DEFAULT_LOG_LINES = 200;
const MAX_LOG_LINES = 2000;

const DEVICE = {
  type: "string",
  description: "The device's id from device_list. Optional: defaults to the running device last used.",
};
const PIXEL = (axis: string) => ({ type: "number", description: `${axis} in pixels of the newest device_screenshot image.` });

function requireNumber(args: Record<string, unknown>, key: string): number {
  const value = args[key];
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`${key} must be a number`);
  return value;
}

function schema(properties: Record<string, unknown>, required: string[] = []): JsonSchema {
  return { type: "object", properties: { ...properties, device: DEVICE }, ...(required.length ? { required } : {}) };
}

type DeviceAction = (deviceId: string, args: Record<string, unknown>) => Promise<ToolResult>;

/** What every device tool shares. */
interface DeviceToolKit {
  readonly service: DeviceService;
  readonly screens: AgentScreens;
  readonly used: DeviceUsed;
  /** A tool on one device: resolves which, runs, and tells the panel. */
  readonly onDevice: (action: DeviceAction) => OrenTool["run"];
}

export function deviceTools(service: DeviceService, used: DeviceUsed): OrenTool[] {
  const kit: DeviceToolKit = {
    service,
    screens: new AgentScreens(service),
    used,
    onDevice: (action) => async (args, { sessionId }: ToolContext) => {
      const deviceId = await service.resolve(optionalString(args, "device"));
      used(sessionId, deviceId);
      return action(deviceId, args);
    },
  };
  return [...lifecycleTools(kit), ...viewTools(kit), ...inputTools(kit)];
}

/** Finding, starting and reading devices, and putting apps on them. */
function lifecycleTools({ service, used, onDevice }: DeviceToolKit): OrenTool[] {
  return [
    {
      name: "device_list",
      description:
        "The iOS Simulators, Android emulators and Android phones on this machine, booted or not, and why a platform " +
        "is unavailable when it is. Use a device's id in the other device_* tools.",
      inputSchema: { type: "object", properties: {} },
      run: async () => textResult(JSON.stringify(await service.listing(), null, 2)),
    },
    {
      name: "device_boot",
      description: "Start a device that isn't running (a simulator or emulator from device_list). Waits until it has booted.",
      inputSchema: { type: "object", properties: { device: { type: "string", description: "The device's id from device_list." } }, required: ["device"] },
      run: async (args, { sessionId }) => {
        const deviceId = await service.boot(requireString(args, "device"));
        used(sessionId, deviceId);
        return textResult(`Booted. Its id is now ${deviceId}.`);
      },
    },
    {
      name: "device_open_url",
      description: "Open a URL on the device: a web page in the browser, or a deep link (myapp://…, exp://…) into an app.",
      inputSchema: schema({ url: { type: "string" } }, ["url"]),
      run: onDevice(async (deviceId, args) => {
        await service.openUrl(deviceId, requireString(args, "url"));
        return textResult("Opened.");
      }),
    },
    {
      name: "device_install",
      description: "Install an app you built: an iOS Simulator .app folder, or an Android .apk. Absolute path.",
      inputSchema: schema({ path: { type: "string", description: "Absolute path to the .app or .apk." } }, ["path"]),
      run: onDevice(async (deviceId, args) => {
        await service.install(deviceId, requireString(args, "path"));
        return textResult("Installed.");
      }),
    },
  ];
}

/** Touching the screen, typing and pressing buttons. */
function inputTools({ service, screens, onDevice }: DeviceToolKit): OrenTool[] {
  return [
    {
      name: "device_tap",
      description: "Tap the screen at a point of the newest device_screenshot image.",
      inputSchema: schema({ x: PIXEL("x"), y: PIXEL("y") }, ["x", "y"]),
      run: onDevice(async (deviceId, args) => {
        const x = requireNumber(args, "x");
        const y = requireNumber(args, "y");
        await service.tap(deviceId, await screens.point(deviceId, x, y));
        return textResult(`Tapped (${x}, ${y}).`);
      }),
    },
    {
      name: "device_swipe",
      description: "Drag a finger across the screen, to scroll or swipe. Points are pixels of the newest device_screenshot image.",
      inputSchema: schema(
        {
          x1: PIXEL("Start x"),
          y1: PIXEL("Start y"),
          x2: PIXEL("End x"),
          y2: PIXEL("End y"),
          duration_ms: { type: "number", description: `How long the drag takes; ${DEFAULT_SWIPE_MS} by default.` },
        },
        ["x1", "y1", "x2", "y2"],
      ),
      run: onDevice(async (deviceId, args) => {
        const from = await screens.point(deviceId, requireNumber(args, "x1"), requireNumber(args, "y1"));
        const to = await screens.point(deviceId, requireNumber(args, "x2"), requireNumber(args, "y2"));
        const duration = typeof args["duration_ms"] === "number" ? args["duration_ms"] : DEFAULT_SWIPE_MS;
        await service.swipe(deviceId, from, to, duration);
        return textResult("Swiped.");
      }),
    },
    {
      name: "device_type",
      description: 'Type text into the focused field, as the keyboard would. "\\n" presses Return. Tap the field first.',
      inputSchema: schema({ text: { type: "string" } }, ["text"]),
      run: onDevice(async (deviceId, args) => {
        await service.type(deviceId, requireString(args, "text"));
        return textResult("Typed.");
      }),
    },
    {
      name: "device_button",
      description: "Press a hardware button. back and recents are Android only; siri is iOS only.",
      inputSchema: schema({ button: { type: "string", enum: [...DEVICE_BUTTONS] } }, ["button"]),
      run: onDevice(async (deviceId, args) => {
        const button = parseDeviceButton(args["button"]);
        await service.button(deviceId, button);
        return textResult(`Pressed ${button}.`);
      }),
    },
  ];
}

/** What the agent sees: the screen and the system log. */
function viewTools({ service, screens, onDevice }: DeviceToolKit): OrenTool[] {
  return [
    {
      name: "device_screenshot",
      description:
        "See the device's screen. Every coordinate the other device tools take is in this image's pixels; take a new " +
        "screenshot after the screen rotates.",
      inputSchema: schema({}),
      run: onDevice(async (deviceId) => {
        const shot = await screens.capture(deviceId);
        return {
          text: `Screenshot of ${deviceId}, ${shot.width}×${shot.height} pixels.`,
          images: [{ data: shot.data.toString("base64"), mimeType: shot.mimeType }],
        };
      }),
    },
    {
      name: "device_logs",
      description: "The newest lines of the device's system log (iOS unified log, Android logcat), to see what an app printed or why it crashed.",
      inputSchema: schema({ lines: { type: "number", description: `How many lines; ${DEFAULT_LOG_LINES} by default.` } }),
      run: onDevice(async (deviceId, args) => {
        const asked = typeof args["lines"] === "number" ? Math.round(args["lines"]) : DEFAULT_LOG_LINES;
        const lines = Math.max(1, Math.min(MAX_LOG_LINES, asked));
        return textResult((await service.logs(deviceId, lines)) || "(the log is empty)");
      }),
    },
  ];
}
