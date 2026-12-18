import type { SourceControlProviderDiscoveryItem } from "@loop/contracts";
import * as Option from "effect/Option";
import { describe, expect, it } from "vite-plus/test";

import { sourceControlReadiness } from "./sourceControlReadiness";

/** A scan of a machine with `gh` signed in: GitHub is the only host fx reports. */
const providers: ReadonlyArray<SourceControlProviderDiscoveryItem> = [
  {
    kind: "github",
    label: "GitHub",
    executable: "gh",
    status: "available",
    version: Option.some("2.95.0"),
    installHint: "Install the GitHub CLI",
    detail: Option.none(),
    auth: {
      status: "authenticated",
      account: Option.some("someone"),
      host: Option.some("github.com"),
      detail: Option.none(),
    },
  },
];

describe("sourceControlReadiness", () => {
  it("is ready for a host the scan found signed in", () => {
    expect(sourceControlReadiness("github", providers)).toEqual({
      ready: true,
      hint: null,
      supported: true,
    });
  });

  it("hides a host the scan does not know, instead of asking for setup", () => {
    expect(sourceControlReadiness("gitlab", providers).supported).toBe(false);
  });

  it("keeps every host listed while no scan has answered", () => {
    expect(sourceControlReadiness("gitlab", null)).toMatchObject({ ready: false, supported: true });
  });
});
