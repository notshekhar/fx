/** What a cell holds, for its colour, and the parts of a JSON one. */

export type CellKind = "number" | "boolean" | "date" | "id" | "json" | "text";

const NUMERIC_TYPE = /^(big|small|tiny|medium)?(int(?!erval)|serial)|^(float|double|real|numeric|decimal|money|oid|year)/i;
const KIND_OF_TYPE: ReadonlyArray<readonly [RegExp, CellKind]> = [
  [/\]$/, "text"],
  [NUMERIC_TYPE, "number"],
  [/^bool/i, "boolean"],
  [/^(date|time|interval)/i, "date"],
  [/^uuid/i, "id"],
  [/^jsonb?/i, "json"],
];

const NUMBER = /^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
const BOOLEAN = /^(true|false|t|f)$/i;
const DATE = /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}.*)?$/;
const JSON_START = /^\s*(\{\s*["}]|\[\s*["{[\]\-\d])/;

export const isNumericType = (type: string) => NUMERIC_TYPE.test(type) && !type.endsWith("]");

/**
 * By the column's type, else by the look of the value: a computed column has
 * no type, and SQLite keeps dates and JSON in text and lets any column hold anything.
 */
export function cellKind(type: string, value: string): CellKind {
  const kind = KIND_OF_TYPE.find(([pattern]) => pattern.test(type))?.[1];
  if (kind === "number" || (!kind && type === "")) {
    if (NUMBER.test(value)) return "number";
    if (kind) return "text";
  }
  if (kind) return kind;
  if (type === "" && BOOLEAN.test(value) && value.length > 1) return "boolean";
  if (DATE.test(value)) return "date";
  return JSON_START.test(value) ? "json" : "text";
}

export interface JsonPart {
  readonly kind: "key" | "string" | "number" | "literal" | "sign";
  readonly text: string;
}

// The last string may be cut off, where the cell stops showing the value.
const JSON_PART = /("(?:[^"\\]|\\.)*(?:"|$))(\s*:)?|(-?\d[\d.eE+-]*)|\b(true|false|null)\b|[^"\dtfn-]+|./gs;

export function jsonParts(text: string): JsonPart[] {
  return Array.from(text.matchAll(JSON_PART)).flatMap(([all, string, colon, number, literal]): JsonPart[] => {
    if (string && colon) return [{ kind: "key", text: string }, { kind: "sign", text: colon }];
    if (string) return [{ kind: "string", text: string }];
    return [{ kind: number ? "number" : literal ? "literal" : "sign", text: all }];
  });
}
