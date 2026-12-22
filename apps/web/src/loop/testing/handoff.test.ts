import { describe, expect, it } from "vitest";

import { handoffDetail } from "../../components/loop/LoopHandoffRow";
import type { TimelineAgent } from "../../components/chat/TimelineGutter";
import { loopHandoffOf } from "../../components/loop/loopEntry";
import { staysVisibleInFold } from "../../components/loop/loopVerbGroup";
import { renderTranscript } from "./renderTranscript";

/**
 * The context handoff row: oren caught an agent up on the thread before the
 * person's message (core/handoff.ts), and the reply says so — t3code's row.
 */
const handoff = (data: Record<string, unknown>) => ({ type: "handoff", data });
const replied = (text: string) => ({ type: "text-delta", data: text });

const agents = new Map([
  ["opencode", { displayName: "OpenCode" }],
  ["antigravity-acp", { displayName: "Antigravity" }],
]) as unknown as ReadonlyMap<string, TimelineAgent>;

describe("a context handoff", () => {
  it("draws as its own row at the start of the reply that carried it, ahead of the answer", async () => {
    const view = await renderTranscript({
      events: [
        handoff({ kind: "delta", from: ["antigravity-acp"], to: "opencode", messages: 4, omitted: 0, summary: false }),
        replied("Back on it."),
      ],
    });
    expect(view.blocks.map((block) => block.kind)).toEqual(["handoff", "assistant"]);
    expect(view.blocks[0]!.label).toBe("delta handoff antigravity-acp → opencode · 4 messages");
  });

  it("stays on screen in a folded turn", async () => {
    const view = await renderTranscript({
      events: [handoff({ kind: "full", from: ["opencode"], to: "antigravity-acp", messages: 2, omitted: 0, summary: true })],
    });
    const entry = view.activities.find((activity) => activity.kind === "loop.handoff");
    expect(entry).toBeDefined();
    const carrier = { loop: { handoff: (entry!.payload as { loopHandoff: unknown }).loopHandoff } };
    expect(loopHandoffOf(carrier)).toMatchObject({ kind: "full", to: "antigravity-acp", summary: true });
    expect(staysVisibleInFold(carrier)).toBe(true);
  });

  it("opens to say what was sent and why", () => {
    expect(
      handoffDetail({ kind: "full", from: ["opencode"], to: "antigravity-acp", messages: 12, omitted: 3, summary: true }, agents),
    ).toBe(
      "Antigravity's session hadn't seen this thread, so oren sent it the summary from the last compaction and the last 12 messages ahead of your message. " +
        "3 older messages didn't fit and were left out; it can read them with thread_read.",
    );
    expect(handoffDetail({ kind: "delta", from: ["antigravity-acp"], to: "opencode", messages: 1, omitted: 0, summary: false }, agents)).toBe(
      "OpenCode resumed its own session, which hadn't seen the last turns here, so oren sent it the 1 message it missed ahead of your message.",
    );
  });
});
