import type { EnvironmentId } from "@loop/contracts";
import { describe, expect, it } from "vitest";

import { computerOptions, resolveComputerScope } from "./computerScope";

const id = (value: string) => value as EnvironmentId;
const environments = [
  { environmentId: id("devbox"), label: "devbox" },
  { environmentId: id("local"), label: "This machine" },
  { environmentId: id("air"), label: "air" },
];

describe("the sidebar's computer picker", () => {
  it("lists this computer first, then the hosts by name", () => {
    const options = computerOptions({ environments, primaryEnvironmentId: id("local") });
    expect(options.map((option) => option.label)).toEqual(["This machine", "air", "devbox"]);
    expect(options[0]?.isThisComputer).toBe(true);
  });

  it("stays on the computer picked last, and comes back to this one when that is gone", () => {
    const options = computerOptions({ environments, primaryEnvironmentId: id("local") });
    expect(resolveComputerScope("devbox", options)).toBe("devbox");
    expect(resolveComputerScope("gone", options)).toBe("local");
    expect(resolveComputerScope(null, options)).toBe("local");
    expect(resolveComputerScope("devbox", [])).toBeNull();
  });
});
