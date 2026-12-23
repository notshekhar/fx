/** What a key does in a grid. */
import { type GridSelection, type GridSize, moveSelection } from "./gridSelection";

export type GridAction =
  | { readonly do: "select"; readonly selection: GridSelection }
  /** `typed`: the character that starts the new value, or null to edit the one there. */
  | { readonly do: "edit"; readonly typed: string | null }
  | { readonly do: "copy" | "inspect" | "clear" };

export interface PressedKey {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
}

const EDIT_KEYS: ReadonlySet<string> = new Set(["Enter", "F2"]);
const CLEAR_KEYS: ReadonlySet<string> = new Set(["Backspace", "Delete"]);

const everything = ({ rows, columns }: GridSize): GridSelection => ({ anchor: { row: 0, column: 0 }, focus: { row: rows - 1, column: columns - 1 } });

function editAction({ key }: PressedKey, plain: boolean): GridAction | null {
  if (EDIT_KEYS.has(key)) return { do: "edit", typed: null };
  if (CLEAR_KEYS.has(key)) return { do: "clear" };
  return plain && key.length === 1 ? { do: "edit", typed: key } : null;
}

/** Null when the key isn't the grid's. */
export function gridAction(
  pressed: PressedKey,
  { selection, size, pageRows, editable }: { selection: GridSelection | null; size: GridSize; pageRows: number; editable: boolean },
): GridAction | null {
  const { key, shiftKey } = pressed;
  const mod = pressed.metaKey || pressed.ctrlKey;
  if (mod && key === "a" && size.rows > 0) return { do: "select", selection: everything(size) };
  if (!selection) return null;
  if (mod && key === "c") return { do: "copy" };
  if (key === " ") return { do: "inspect" };
  const isTab = key === "Tab";
  const direction = isTab ? (shiftKey ? "ArrowLeft" : "ArrowRight") : key;
  const moved = moveSelection(selection, { key: direction, extend: shiftKey && !isTab, jump: mod }, size, pageRows);
  if (moved) return { do: "select", selection: moved };
  return editable ? editAction(pressed, !mod && !pressed.altKey) : null;
}
