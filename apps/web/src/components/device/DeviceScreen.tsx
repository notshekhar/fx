/**
 * A running device's live screen inside a phone-shaped bezel. Click to tap,
 * drag to swipe, hold to long-press; while it has focus, typing and pasting
 * go to the device's focused field.
 */
import { LoaderCircle } from "lucide-react";
import {
  type ClipboardEvent,
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { cn } from "~/lib/utils";
import { deviceCalls, type Device, type DeviceFrame } from "~/loop/devices";

import { gestureOf, textForKey, type PointerSample } from "./deviceInput";

/** Keys typed within this window go to the device as one call. */
const TYPE_BATCH_MS = 40;
/** Room around the bezel: the panel's padding plus the bezel itself, in CSS pixels. */
const SCREEN_INSET_PX = 62;
const BEZEL_PX = 7;

interface Size {
  readonly width: number;
  readonly height: number;
}

/** The largest size of the given aspect that fits the element, tracked as it resizes. */
function useFittedSize(aspect: Size | null): { ref: (element: HTMLDivElement | null) => void; size: Size | null } {
  const [box, setBox] = useState<Size | null>(null);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((element: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!element) return;
    observer.current = new ResizeObserver(([entry]) => {
      if (entry) setBox({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.current.observe(element);
  }, []);
  if (!box || !aspect) return { ref, size: null };
  const room = { width: box.width - SCREEN_INSET_PX, height: box.height - SCREEN_INSET_PX };
  const scale = Math.max(0, Math.min(room.width / aspect.width, room.height / aspect.height));
  return { ref, size: { width: Math.floor(aspect.width * scale), height: Math.floor(aspect.height * scale) } };
}

interface TouchMark {
  readonly x: number;
  readonly y: number;
}

/** Collects key presses briefly so a fast typist sends words, not one call per letter. */
function useTypingBatch(deviceId: string, onError: (message: string) => void): (text: string) => void {
  const pending = useRef("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return useCallback(
    (text: string) => {
      pending.current += text;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        const batch = pending.current;
        pending.current = "";
        deviceCalls.type(deviceId, batch).catch((error: unknown) => onError(String(error)));
      }, TYPE_BATCH_MS);
    },
    [deviceId, onError],
  );
}

export function DeviceScreen(props: { device: Device; frame: DeviceFrame | null; onError: (message: string) => void }) {
  const { device, frame, onError } = props;
  const imageRef = useRef<HTMLImageElement>(null);
  const start = useRef<PointerSample | null>(null);
  const [touch, setTouch] = useState<TouchMark | null>(null);
  const type = useTypingBatch(device.id, onError);
  const fitted = useFittedSize(frame);

  const mark = (event: PointerEvent) => {
    const rect = imageRef.current?.getBoundingClientRect();
    if (rect) setTouch({ x: event.clientX - rect.left, y: event.clientY - rect.top });
  };
  const onPointerDown = (event: PointerEvent<HTMLImageElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { clientX: event.clientX, clientY: event.clientY, time: event.timeStamp };
    mark(event);
  };
  const onPointerMove = (event: PointerEvent<HTMLImageElement>) => {
    if (start.current) mark(event);
  };
  const onPointerUp = (event: PointerEvent<HTMLImageElement>) => {
    const began = start.current;
    const rect = imageRef.current?.getBoundingClientRect();
    start.current = null;
    setTouch(null);
    if (!began || !rect) return;
    const gesture = gestureOf(began, { clientX: event.clientX, clientY: event.clientY, time: event.timeStamp }, rect);
    const sent =
      gesture.kind === "tap"
        ? deviceCalls.tap(device.id, gesture.point)
        : deviceCalls.swipe(device.id, gesture.from, gesture.to, gesture.durationMs);
    sent.catch((error: unknown) => onError(String(error)));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const text = textForKey(event);
    if (text === null) return;
    event.preventDefault();
    type(text);
  };
  const onPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    const text = event.clipboardData.getData("text/plain");
    if (!text) return;
    event.preventDefault();
    type(text);
  };

  return (
    <div
      ref={fitted.ref}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      className="group/screen flex min-h-0 flex-1 items-center justify-center overflow-hidden outline-none"
      aria-label={`${device.name} screen. Click to tap, drag to swipe; type while focused.`}
    >
      {frame && fitted.size ? (
        <div
          className={cn(
            "relative rounded-[2.4rem] bg-neutral-950 shadow-2xl ring-1 ring-black/40 transition-shadow dark:ring-white/10",
            "group-focus-visible/screen:ring-2 group-focus-visible/screen:ring-primary/60",
          )}
          style={{ padding: BEZEL_PX }}
        >
          <img
            ref={imageRef}
            src={frame.dataUrl}
            alt=""
            draggable={false}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => ((start.current = null), setTouch(null))}
            className="block cursor-pointer touch-none select-none rounded-[2rem]"
            style={fitted.size}
          />
          {touch ? (
            <span
              aria-hidden
              className="pointer-events-none absolute size-7 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/70 bg-white/35 shadow-[0_0_0_4px_rgba(255,255,255,0.12)]"
              style={{ left: touch.x + BEZEL_PX, top: touch.y + BEZEL_PX }}
            />
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 text-xs text-muted-foreground">
          <LoaderCircle className="size-5 animate-spin" />
          Connecting to {device.name}…
        </div>
      )}
    </div>
  );
}
