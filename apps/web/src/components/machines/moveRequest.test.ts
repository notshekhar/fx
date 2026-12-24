import type { EnvironmentId } from "@loop/contracts";
import { describe, expect, it } from "vitest";

import type { MachineOption } from "./machineOptions";
import { moveMenuItems, pickedMoveTarget } from "./moveRequest";

const machine = (id: string, online = true): MachineOption => ({
  environmentId: id as EnvironmentId,
  label: id,
  isThisMachine: id === "here",
  online,
});
const here = machine("here");
const studio = machine("studio");
const laptop = machine("laptop", false);
const menu = (machines: readonly MachineOption[], from: string, working = false) =>
  moveMenuItems(machines, { environmentId: from as EnvironmentId, working });

describe("Move to…", () => {
  it("is offered only when there is another machine", () => {
    expect(menu([here], "here")).toEqual([]);
    expect(menu([here, studio], "gone")).toEqual([]);
  });

  it("lists the other machines, and refuses one that is offline", () => {
    const [item] = menu([here, studio, laptop], "here");
    expect(item).toMatchObject({ label: "Move to…", disabled: false });
    expect(item!.children).toEqual([
      { id: "move:studio", label: "studio", disabled: false },
      { id: "move:laptop", label: "laptop (offline)", disabled: true },
    ]);
  });

  it("waits for a working thread, and for its machine", () => {
    expect(menu([here, studio], "here", true)[0]).toMatchObject({ disabled: true });
    expect(menu([here, laptop], "laptop")[0]).toMatchObject({ disabled: true });
  });

  it("knows the machine behind what was picked", () => {
    expect(pickedMoveTarget([here, studio], "move:studio")).toBe(studio);
    expect(pickedMoveTarget([here, studio], "archive")).toBeNull();
    expect(pickedMoveTarget([here, studio], null)).toBeNull();
  });
});
