/** The server-sent events of a tab's request, while they come and after. */
import { clearEvents, type Send } from "~/api/sends";

import { LiveLog, type LiveStatus } from "./LiveLog";

const OPEN: LiveStatus = { label: "Streaming", dot: "bg-success" };
const ENDED: LiveStatus = { label: "Ended", dot: "bg-muted-foreground/40" };

export function EventLog({ tabId, send: { events, sending } }: { tabId: string; send: Send }) {
  return <LiveLog frames={events} status={sending ? OPEN : ENDED} waiting={sending ? "Connected. Waiting for an event…" : "No events."} onClear={() => clearEvents(tabId)} />;
}
