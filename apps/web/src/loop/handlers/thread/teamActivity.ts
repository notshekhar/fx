import type { TeamPart, TranscriptMessage } from "@loop/transcript";

import { clientThreadIdFor } from "../dispatch.ts";
import type { Rows } from "../threadRows.ts";

/** Payload key for something another thread wrote into this one. */
export const LOOP_TEAM_PAYLOAD_KEY = "loopTeam";
/** Activity kind for a thread card (a subthread's brief, a message, a report). */
export const TEAM_ACTIVITY_KIND = "loop.team";

/** A thread named on a card, by the id this client routes it under. */
const peerOf = (peer: { id: string; title: string }) => ({
  id: peer.id,
  threadId: clientThreadIdFor(peer.id),
  title: peer.title,
});

/** The data-team part as a card payload, its senders routable by this client's ids. */
function teamPayloadOf(data: TeamPart["data"]): Record<string, unknown> {
  return {
    kind: data.kind,
    ...(data.teamId ? { teamId: data.teamId } : {}),
    ...(data.from ? { from: peerOf(data.from) } : {}),
    ...(data.title ? { title: data.title } : {}),
    ...(data.text ? { text: data.text } : {}),
    ...(data.mail ? { mail: data.mail.map((m) => ({ ...m, from: peerOf(m.from) })) } : {}),
    ...(data.midTurn ? { midTurn: true } : {}),
  };
}

function teamSummaryOf(data: TeamPart["data"]): string {
  if (data.kind === "spawn") return `Brief from ${data.from?.title ?? "the parent thread"}`;
  const first = data.mail?.[0];
  return first?.kind === "report"
    ? `Thread update from ${first.from.title}`
    : `Message from ${first?.from.title ?? "another thread"}`;
}

export function pushTeamActivity(
  out: Rows,
  id: string,
  turnId: string | null,
  createdAt: string,
  data: TeamPart["data"],
): void {
  out.activities.push({
    id,
    tone: "info",
    kind: TEAM_ACTIVITY_KIND,
    summary: teamSummaryOf(data),
    payload: {
      detail: data.kind === "spawn" ? (data.text ?? "") : (data.mail ?? []).map((m) => m.text).join("\n\n"),
      [LOOP_TEAM_PAYLOAD_KEY]: teamPayloadOf(data),
    },
    turnId,
    createdAt,
  });
}

export const teamPartIn = (message: TranscriptMessage) =>
  message.parts.find((part): part is TeamPart => part.type === "data-team");

/** The client ids a card's senders resolve to now: they change when a draft binds. */
export function teamPeersKey(team: TeamPart): string {
  const peers = [team.data.from, ...(team.data.mail ?? []).map((m) => m.from)];
  return peers.flatMap((peer) => (peer ? [clientThreadIdFor(peer.id)] : [])).join(",");
}
