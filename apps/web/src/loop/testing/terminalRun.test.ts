import { describe, expect, it } from "vitest";

import { staysVisibleInFold } from "../../components/loop/loopVerbGroup";
import { renderTranscript } from "./renderTranscript";

const ran = (terminalId: string, command: string) => ({ type: "terminal-run", data: { terminalId, command } });

describe("a command the person ran in a terminal", () => {
  it("draws as its own row between turns, opens no turn, and carries no agent's mark", async () => {
    const view = await renderTranscript({ events: [ran("run-1", "bun test")] });
    expect(view.blocks.map(({ kind, label }) => [kind, label])).toEqual([["terminal", "bun test"]]);
    expect(view.rows.map((row) => row.mark)).toEqual([undefined]);
  });

  it("sits where it was run while a reply is written, and the reply goes on below", async () => {
    const view = await renderTranscript({
      events: [
        { type: "user-message", data: { id: "u1", text: "go" } },
        { type: "text-delta", data: "Before." },
        ran("run-1", "ls"),
        { type: "text-delta", data: "After." },
      ],
      running: true,
    });
    expect(view.blocks.map((block) => block.kind)).toEqual(["user", "assistant", "terminal", "assistant"]);
  });

  it("stays on screen when its turn folds", () => {
    expect(staysVisibleInFold({ loop: { terminal: { terminalId: "run-1", command: "ls" } } })).toBe(true);
  });
});
