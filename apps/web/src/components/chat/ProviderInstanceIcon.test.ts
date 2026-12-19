import { describe, expect, it } from "vitest";

import { providerInstanceInitials } from "./ProviderInstanceIcon";

describe("an instance's initials", () => {
  it("tell two accounts of one agent apart by the account's own name", () => {
    expect(providerInstanceInitials("Claude Code · Work")).toBe("WO");
    expect(providerInstanceInitials("Claude Code · Side Project")).toBe("SP");
    expect(providerInstanceInitials("Claude Code")).toBe("CC");
  });
});
