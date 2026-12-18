import { describe, expect, it } from "vite-plus/test";

import { resolveChangeRequestPresentation } from "./sourceControl.ts";

describe("source control presentation", () => {
  it("falls back to generic change request copy for unknown providers", () => {
    expect(
      resolveChangeRequestPresentation({ kind: "unknown", name: "forge", baseUrl: "" }),
    ).toEqual(
      expect.objectContaining({
        shortName: "change request",
        longName: "change request",
      }),
    );
  });
});
