import { expect, it } from "vitest";

import { gridAction } from "./gridKeys";
import { selectCell } from "./gridSelection";

const selection = selectCell({ row: 1, column: 1 });
const press = (key: string, held: { metaKey?: boolean; shiftKey?: boolean } = {}, editable = true) =>
  gridAction({ key, shiftKey: false, altKey: false, metaKey: false, ctrlKey: false, ...held }, { selection, size: { rows: 3, columns: 3 }, pageRows: 2, editable });

it("moves, copies and edits, and leaves other shortcuts alone", () => {
  expect(press("Tab")).toEqual({ do: "select", selection: selectCell({ row: 1, column: 2 }) });
  expect(press("ArrowDown", { shiftKey: true })).toEqual({ do: "select", selection: { anchor: selection.anchor, focus: { row: 2, column: 1 } } });
  expect(press("c", { metaKey: true })).toEqual({ do: "copy" });
  expect(press("x")).toEqual({ do: "edit", typed: "x" });
  expect(press("Enter")).toEqual({ do: "edit", typed: null });
  expect(press("x", { metaKey: true })).toBeNull();
  expect(press("x", {}, false)).toBeNull();
  expect(press("Backspace", {}, false)).toBeNull();
});
