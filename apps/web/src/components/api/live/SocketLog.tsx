/** Everything said on a tab's WebSocket, Socket.IO or UDP connection. */
import type { SocketStatus } from "@oren/api-client";

import { clearFrames, sockets } from "~/api/sockets";

import { Centered } from "../../workbench/Centered";
import { LiveLog, type LiveStatus } from "./LiveLog";

const STATUS: Readonly<Record<SocketStatus, LiveStatus>> = {
  connecting: { label: "Connecting…", dot: "bg-warning" },
  open: { label: "Connected", dot: "bg-success" },
  closed: { label: "Closed", dot: "bg-muted-foreground/40" },
  failed: { label: "Failed", dot: "bg-destructive" },
};

export function SocketLog({ tabId }: { tabId: string }) {
  const socket = sockets.useTab(tabId);
  if (!socket) return <Centered>Connect, and what is said shows here.</Centered>;
  const { status, frames, error } = socket;
  return (
    <>
      {error ? <p className="shrink-0 select-text border-border/50 border-b bg-destructive/8 px-3 py-2 text-destructive text-xs">{error}</p> : null}
      <LiveLog frames={frames} status={STATUS[status]} waiting="Nothing has been said yet." onClear={() => clearFrames(tabId)} />
    </>
  );
}
