/** Settings → Keybindings, at the core's seam: kept, and announced. */
import { describe, expect, test } from "bun:test";

import { harness, replyScript } from "./testing.js";

describe("the person's shortcuts", () => {
  test("are kept across restarts, and every window is told", async () => {
    const first = harness(replyScript);
    expect(await first.core.call("keybindings.get", {})).toBeNull();
    const changes = { removed: [], added: [{ key: "mod+y", command: "terminal.toggle" }] };
    await first.core.call("keybindings.set", { changes });
    expect(first.notes.map((note) => note.method)).toContain("keybindings.changed");
    await first.core.stop();
    const { core } = harness(replyScript, first.path);
    expect(await core.call("keybindings.get", {})).toEqual(changes);
    await core.stop();
  });
});
