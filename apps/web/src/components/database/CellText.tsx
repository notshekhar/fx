/** A value on one line, in the SQL editor's colours for its kind. */
import { type CellKind, cellKind, type JsonPart, jsonParts } from "~/database/cellKind";

/** A cell shows the start of its value; the value pane has all of it. */
const SHOWN_CHARS = 300;

export type CellValue = string | null | undefined;

/** Plain text keeps the usual colour: it is most of a table, and the rest stands out against it. */
const KIND_COLOUR: Readonly<Record<Exclude<CellKind, "json">, string | undefined>> = {
  number: "text-chip-orange-foreground",
  boolean: "text-chip-violet-foreground",
  date: "text-chip-blue-foreground",
  id: "text-muted-foreground",
  text: undefined,
};
const JSON_COLOUR: Readonly<Record<JsonPart["kind"], string>> = {
  key: "text-chip-blue-foreground",
  string: "text-chip-green-foreground",
  number: "text-chip-orange-foreground",
  literal: "text-chip-violet-foreground",
  sign: "text-muted-foreground/70",
};

const oneLine = (value: string) => (value.length > SHOWN_CHARS ? `${value.slice(0, SHOWN_CHARS)}…` : value).replace(/\r?\n/g, " ↵ ");

/** `undefined`: a new row's value, left to the database. */
export function CellText({ value, type }: { value: CellValue; type: string }) {
  if (typeof value !== "string" || value === "") {
    return <span className="text-muted-foreground/45 italic">{value === null ? "NULL" : value === undefined ? "default" : "empty"}</span>;
  }
  const kind = cellKind(type, value);
  const text = oneLine(value);
  if (kind !== "json") return <span className={KIND_COLOUR[kind]}>{text}</span>;
  return jsonParts(text).map((part, index) => (
    <span className={JSON_COLOUR[part.kind]} key={index}>
      {part.text}
    </span>
  ));
}
