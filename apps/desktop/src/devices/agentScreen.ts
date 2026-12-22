/**
 * The screen as an agent sees it. A phone screenshot is ~1200×2600 pixels;
 * models scale images that large down before reading them, so the pixel an
 * agent points at would not be the pixel it saw. oren shrinks the screenshot
 * itself (macOS `sips`) and takes tap coordinates in that shrunk image's
 * pixels, remembering its size per device.
 */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { runCommand } from "./exec.js";
import { imageSize } from "./imageSize.js";
import type { DeviceService } from "./service.js";
import type { ScreenPoint, Screenshot } from "./types.js";

/** Within the long edge Claude reads without scaling (1568 px), with room to spare. */
export const AGENT_IMAGE_MAX_EDGE = 1280;

/** Makes a screenshot fit `maxEdge`; returns it unchanged when it already does or can't be shrunk. */
export type Shrink = (shot: Screenshot, maxEdge: number) => Promise<Screenshot>;

/** `sips` ships with macOS; elsewhere the screenshot goes out at full size. */
export const sipsShrink: Shrink = async (shot, maxEdge) => {
  if (Math.max(shot.width, shot.height) <= maxEdge || process.platform !== "darwin") return shot;
  const folder = await mkdtemp(join(tmpdir(), "oren-device-"));
  try {
    const source = join(folder, shot.mimeType === "image/png" ? "in.png" : "in.jpg");
    const target = join(folder, "out.jpg");
    await writeFile(source, shot.data);
    await runCommand("sips", ["-Z", String(maxEdge), "-s", "format", "jpeg", source, "--out", target], { env: process.env });
    const data = await readFile(target);
    return { data, mimeType: "image/jpeg", ...imageSize(data) };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
};

export class AgentScreens {
  readonly #service: DeviceService;
  readonly #shrink: Shrink;
  readonly #sizes = new Map<string, { width: number; height: number }>();

  constructor(service: DeviceService, shrink: Shrink = sipsShrink) {
    this.#service = service;
    this.#shrink = shrink;
  }

  /** A screenshot sized for the agent; later points are read in its pixels. */
  async capture(id: string): Promise<Screenshot> {
    const shot = await this.#shrink(await this.#service.screenshot(id), AGENT_IMAGE_MAX_EDGE);
    this.#sizes.set(id, { width: shot.width, height: shot.height });
    return shot;
  }

  /** A point in the agent's screenshot pixels, as a fraction of the screen. */
  async point(id: string, x: number, y: number): Promise<ScreenPoint> {
    const size = this.#sizes.get(id) ?? (await this.capture(id));
    if (x < 0 || y < 0 || x > size.width || y > size.height) {
      throw new Error(`(${x}, ${y}) is outside the ${size.width}×${size.height} screenshot`);
    }
    return { x: x / size.width, y: y / size.height };
  }
}
