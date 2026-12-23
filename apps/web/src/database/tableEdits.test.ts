import { describe, expect, it } from "vitest";

import { moveSelection, selectCell, selectedRows } from "./gridSelection";
import { countEdits, NO_EDITS, rowEditsOf, shownRows, withCell, withRowAdded, withRowsDeleted } from "./tableEdits";

const page = { columns: ["id", "name"], rows: [["1", "a"], ["2", null], ["3", "c"]] };

describe("table edits", () => {
  it("a cell set back to what it was is no edit", () => {
    const changed = withCell(NO_EDITS, page, 1, "name", "b");
    expect(shownRows(page, changed)[1]).toMatchObject({ cells: ["2", "b"], state: "changed" });
    expect(withCell(changed, page, 1, "name", null)).toEqual(NO_EDITS);
  });

  it("saves deletes, then changes by the key as it was, then new rows", () => {
    let edits = withCell(NO_EDITS, page, 0, "id", "10");
    edits = withCell(edits, page, 2, "name", "x");
    edits = withRowAdded(edits);
    edits = withCell(edits, page, 3, "name", "new");
    edits = withRowsDeleted(edits, page, [2]);
    expect(countEdits(edits)).toBe(3);
    expect(rowEditsOf(edits, page, ["id"])).toEqual([
      { kind: "delete", key: { id: "3" } },
      { kind: "update", key: { id: "1" }, values: { id: "10" } },
      { kind: "insert", values: { name: "new" } },
    ]);
    expect(shownRows(page, edits).map(({ state }) => state)).toEqual(["changed", "same", "deleted", "added"]);
    expect(shownRows(page, edits)[3]!.cells).toEqual([undefined, "new"]);
  });

  it("deleting again brings a row back, and an added row just goes", () => {
    const edits = withRowAdded(withRowsDeleted(NO_EDITS, page, [0]));
    expect(withRowsDeleted(edits, page, [0, 3])).toEqual(NO_EDITS);
  });
});

describe("moveSelection", () => {
  const size = { rows: 10, columns: 3 };
  const move = (key: string, more = {}) => moveSelection(selectCell({ row: 5, column: 1 }), { key, extend: false, jump: false, ...more }, size, 4);
  it("moves, jumps and grows inside the grid", () => {
    expect(move("ArrowDown")).toEqual(selectCell({ row: 6, column: 1 }));
    expect(move("ArrowRight", { jump: true })).toEqual(selectCell({ row: 5, column: 2 }));
    expect(move("PageDown")!.focus.row).toBe(9);
    expect(selectedRows(move("ArrowUp", { extend: true })!)).toEqual([4, 5]);
    expect(move("a")).toBeNull();
  });
});
