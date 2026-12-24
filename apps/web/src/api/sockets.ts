/** A tab's live connection: WebSocket, Socket.IO or UDP. */
import type { SocketFrame, SocketStatus } from "@oren/api-client";

import { errorText } from "~/lib/errorText";

import { onApiNews, type RequestRef, sendApi, type SocketOutgoing } from "./client";
import { perTab } from "./perTab";

export interface Socket {
  readonly socketId: string;
  readonly status: SocketStatus;
  readonly frames: readonly SocketFrame[];
  readonly error: string | null;
}

const MAX_FRAMES = 5000;

export const sockets = perTab<Socket>();

onApiNews("socket", ({ socketId, status, frames }) => {
  const tabId = Object.entries(sockets.all()).find(([, socket]) => socket.socketId === socketId)?.[0];
  if (tabId) sockets.change(tabId, (socket) => ({ ...socket, status, frames: [...socket.frames, ...frames].slice(-MAX_FRAMES) }));
});

export const isLive = (socket: Socket | undefined) => socket?.status === "connecting" || socket?.status === "open";

export async function connectSocket(tabId: string, ref: RequestRef): Promise<void> {
  disconnectSocket(tabId);
  const socketId = crypto.randomUUID();
  sockets.set(tabId, { socketId, status: "connecting", frames: [], error: null });
  try {
    await sendApi.openSocket(ref, socketId);
  } catch (cause) {
    sockets.change(tabId, (socket) => (socket.socketId === socketId ? { ...socket, status: "failed", error: errorText(cause) } : socket));
  }
}

export function disconnectSocket(tabId: string): void {
  const socket = sockets.get(tabId);
  if (isLive(socket)) void sendApi.closeSocket(socket!.socketId);
}

export async function sendMessage(tabId: string, message: SocketOutgoing): Promise<void> {
  const socket = sockets.get(tabId);
  if (!socket) return;
  try {
    await sendApi.sendMessage(socket.socketId, message);
    sockets.change(tabId, (current) => ({ ...current, error: null }));
  } catch (cause) {
    sockets.change(tabId, (current) => ({ ...current, error: errorText(cause) }));
  }
}

export function clearFrames(tabId: string): void {
  sockets.change(tabId, (socket) => ({ ...socket, frames: [] }));
}
