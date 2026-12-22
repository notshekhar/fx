/**
 * The Device panel's data: which devices exist, the live screen of one, its
 * log, and the calls that drive it. oren core answers every `device.*` method
 * (apps/desktop core/handlers/devices.ts); points go over as fractions of the
 * screen, so the panel can draw it at any size.
 *
 * The screen is streamed as back-to-back screenshots, one request in flight
 * at a time: a warm iOS screenshot takes ~80-90 ms, so about 10 frames a
 * second, and the stream pauses while the window is hidden.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "~/lib/storage";

import { loopCall, onLoopEvent } from "./transport";

export type DevicePlatform = "ios" | "android";

export interface Device {
  readonly id: string;
  readonly name: string;
  readonly platform: DevicePlatform;
  readonly kind: "simulator" | "emulator" | "physical";
  readonly state: "booted" | "shutdown";
  readonly os: string;
}

export interface PlatformStatus {
  readonly available: boolean;
  readonly reason?: string;
}

export interface DeviceListing {
  readonly devices: readonly Device[];
  readonly platforms: Readonly<Partial<Record<DevicePlatform, PlatformStatus>>>;
}

export interface DeviceFrame {
  readonly dataUrl: string;
  readonly width: number;
  readonly height: number;
}

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export type DeviceButton = "home" | "back" | "recents" | "lock" | "volume_up" | "volume_down" | "siri";

/** Devices come and go (an emulator booted from a terminal, a phone plugged in). */
const LIST_POLL_MS = 4000;
/** Rest between frames, so a fast device doesn't take the whole IPC channel. */
const FRAME_GAP_MS = 30;
/** After a failed frame (the device is still booting, or just went away). */
const FRAME_RETRY_MS = 1000;
const LOG_POLL_MS = 2500;

export const deviceCalls = {
  list: () => loopCall<DeviceListing>("device.list"),
  boot: (id: string) => loopCall<{ id: string }>("device.boot", { id }),
  shutdown: (id: string) => loopCall("device.shutdown", { id }),
  screenshot: (id: string) => loopCall<DeviceFrame>("device.screenshot", { id }),
  tap: (id: string, point: ScreenPoint) => loopCall("device.tap", { id, ...point }),
  swipe: (id: string, from: ScreenPoint, to: ScreenPoint, durationMs: number) =>
    loopCall("device.swipe", { id, x1: from.x, y1: from.y, x2: to.x, y2: to.y, durationMs }),
  type: (id: string, text: string) => loopCall("device.type", { id, text }),
  button: (id: string, button: DeviceButton) => loopCall("device.button", { id, button }),
  rotate: (id: string) => loopCall("device.rotate", { id }),
  logs: (id: string) => loopCall<{ text: string }>("device.logs", { id }),
};

interface DeviceSelectionState {
  /** The device the panel shows; kept across restarts. */
  readonly selectedId: string | null;
  select: (id: string | null) => void;
}

export const useDeviceSelection = create<DeviceSelectionState>()(
  persist(
    (set) => ({
      selectedId: null,
      select: (selectedId) => set({ selectedId }),
    }),
    {
      name: "oren:device-selection:v1",
      storage: createJSONStorage(() => resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined)),
    },
  ),
);

/** Calls `listener` when an agent in `sessionId` uses a device (oren core's `device.used`). */
export function onDeviceUsed(listener: (sessionId: string, deviceId: string) => void): () => void {
  return onLoopEvent((event) => {
    const part = event.part as { type?: unknown; data?: { deviceId?: unknown } } | null;
    if (part?.type === "device" && typeof part.data?.deviceId === "string") listener(event.sessionId, part.data.deviceId);
  });
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs `step` again `gapMs` after each run ends — never two at once, so a slow
 * device can't pile requests up — and `retryMs` after one fails or while the
 * window is hidden. Returns the stop function.
 */
function poll(step: () => Promise<void>, gapMs: number, retryMs: number): () => void {
  let running = true;
  void (async () => {
    while (running) {
      if (document.hidden) {
        await wait(retryMs);
        continue;
      }
      try {
        await step();
        await wait(gapMs);
      } catch {
        await wait(retryMs);
      }
    }
  })();
  return () => {
    running = false;
  };
}

const messageOf = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));

/** Every device, refreshed while the panel is open; `refresh` re-reads at once (after a boot). */
export function useDeviceListing(): {
  listing: DeviceListing | null;
  error: string | null;
  refresh: () => Promise<void>;
} {
  const [listing, setListing] = useState<DeviceListing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const next = await deviceCalls.list();
      if (!mounted.current) return;
      setListing(next);
      setError(null);
    } catch (failure) {
      if (mounted.current) setError(messageOf(failure));
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    const stop = poll(refresh, LIST_POLL_MS, LIST_POLL_MS);
    return () => {
      mounted.current = false;
      stop();
    };
  }, [refresh]);

  return { listing, error, refresh };
}

/** The newest frame of a running device's screen, streamed while `live`. */
export function useDeviceFrames(deviceId: string | null, live: boolean): DeviceFrame | null {
  const [frame, setFrame] = useState<DeviceFrame | null>(null);

  useEffect(() => {
    setFrame(null);
    if (!deviceId || !live) return;
    let current = true;
    const stop = poll(
      async () => {
        const next = await deviceCalls.screenshot(deviceId);
        if (current) setFrame(next);
      },
      FRAME_GAP_MS,
      FRAME_RETRY_MS,
    );
    return () => {
      current = false;
      stop();
    };
  }, [deviceId, live]);

  return frame;
}

/** The device's recent system log, re-read while `open`. */
export function useDeviceLogs(deviceId: string | null, open: boolean): string {
  const [text, setText] = useState("");

  useEffect(() => {
    setText("");
    if (!deviceId || !open) return;
    let current = true;
    const stop = poll(
      async () => {
        const next = await deviceCalls.logs(deviceId).then(
          (result) => result.text,
          (failure: unknown) => messageOf(failure),
        );
        if (current) setText(next);
      },
      LOG_POLL_MS,
      LOG_POLL_MS,
    );
    return () => {
      current = false;
      stop();
    };
  }, [deviceId, open]);

  return text;
}

