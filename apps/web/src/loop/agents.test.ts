import { describe, expect, it } from "vitest";

import { type AgentRow, outdatedAgents } from "./agents";

const row = (id: string, extra: Partial<AgentRow> = {}): AgentRow => ({
  id,
  name: id,
  builtin: true,
  enabled: true,
  source: "npx",
  updateAvailable: true,
  state: "ready",
  accounts: [],
  authMethods: [],
  canLogout: false,
  ...extra,
});

describe("outdatedAgents", () => {
  it("takes agents with a newer version, but not their accounts or one already being installed", () => {
    const agents = [
      row("claude"),
      row("claude--work", { account: { agentId: "claude", name: "work", env: {} } }),
      row("codex", { updateAvailable: false }),
      row("grok", { busy: "Installing…" }),
      row("opencode"),
    ];
    expect(outdatedAgents(agents).map((agent) => agent.id)).toEqual(["claude", "opencode"]);
  });
});
