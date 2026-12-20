/**
 * CSV / TSV as rows, for the table view (RFC 4180: quoted fields may hold the
 * delimiter, newlines and doubled quotes). Stops at a row cap so a
 * million-line export cannot freeze the panel; the caller says it stopped.
 */
export interface DelimitedTable {
  readonly rows: string[][];
  /** More rows followed the cap. */
  readonly truncated: boolean;
}

export const MAX_TABLE_ROWS = 5_000;

export function delimiterForPath(path: string): "," | "\t" {
  return /\.tsv$/i.test(path) ? "\t" : ",";
}

export function parseDelimited(text: string, delimiter: string, maxRows = MAX_TABLE_ROWS): DelimitedTable {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let index = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const endRow = () => {
    row.push(field);
    rows.push(row);
    row = [];
    field = "";
  };
  for (; index < text.length; index++) {
    const char = text[index]!;
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[index + 1] === '"') field += text[++index];
      else quoted = false;
    } else if (char === '"' && field === "") quoted = true;
    else if (char === delimiter) {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index++;
      endRow();
      if (rows.length > maxRows) return { rows: rows.slice(0, maxRows), truncated: true };
    } else field += char;
  }
  if (field !== "" || row.length > 0) endRow();
  return { rows, truncated: false };
}
