/** Messages of connections that stay open, whichever kind, in one shape. */
import type { SocketFrame, StreamEvent } from "@oren/api-client";

export interface LiveFrame extends SocketFrame {
  /** What an event stream calls the event, to go on from there. */
  readonly id?: string | null;
}

const encoder = new TextEncoder();

/** A server-sent event; one without a name is a plain "message". */
export function frameOfEvent({ index, offsetMs, event, data, id }: StreamEvent): LiveFrame {
  return { index, offsetMs, direction: "received", text: data, binary: false, size: encoder.encode(data).length, event: event === "message" ? null : event, id };
}

/** Those with the text in them or in their event's name, in any case. */
export function matching(frames: readonly LiveFrame[], search: string): readonly LiveFrame[] {
  const wanted = search.trim().toLowerCase();
  if (wanted === "") return frames;
  return frames.filter(({ text, event }) => text.toLowerCase().includes(wanted) || (event?.toLowerCase().includes(wanted) ?? false));
}
