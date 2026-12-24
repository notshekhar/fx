/**
 * A YAML file that can be edited without disturbing the rest of it.
 *
 * Collections live in git and are shared with other tools, so a save must
 * show up as the lines the person changed. Only top-level sections that
 * changed are written again; every other byte is copied from the file. Within
 * a changed section, keys oren doesn't know, their order, comments and each
 * value's quoting stay.
 */
import { Document, isAlias, isMap, isScalar, isSeq, Pair, parseDocument, Scalar, visit, YAMLMap, YAMLSeq, type Node } from "yaml";

/** Everything is read as text, so `1.10` isn't rounded to `1.1` on its way through. */
const AS_TEXT = { schema: "failsafe" } as const;
/** Top-level keys that get a blank line before them when oren adds them. */
const SPACED_KEYS = new Set(["info", "http", "graphql", "websocket", "udp", "runtime", "settings", "examples", "docs", "mock", "request", "variables"]);
/** Text another tool would read as something other than a string, unless it is quoted. */
const LOOKS_TYPED = /^(?:true|false|yes|no|on|off|y|n|null|~|[-+]?(?:\.inf|\.nan)|0x[0-9a-f]+|0o[0-7]+|[-+]?(?:\d[\d_]*)?\.?\d*(?:e[-+]?\d+)?)$/i;
/** Blank lines and unindented comments, which belong to whatever comes after them. */
const TRAILING_LINES = /(?:^[ \t]*(?:\r?\n|$)|^#.*(?:\r?\n|$))+$/m;

export type YamlNode = Node | null | undefined;

export class YamlFile {
  readonly root: YAMLMap;
  readonly #source: string;
  readonly #layout: { readonly indent: number; readonly indentSeq: boolean };
  /** Each top-level section as it was read: its text in the file, and as printed for comparing. */
  readonly #sections: ReadonlyMap<string, { readonly text: string; readonly printed: string }>;
  readonly #header: string;

  constructor(source: string) {
    const document = parseDocument(source, AS_TEXT);
    const problem = document.errors[0];
    if (problem) throw new Error(`This file isn't valid YAML: ${problem.message.split("\n", 1)[0]}`);
    expandAliases(document as unknown as Document);
    const contents = document.contents ?? new YAMLMap();
    if (!isMap(contents)) throw new Error("This file isn't a list of keys and values.");
    this.root = contents as unknown as YAMLMap;
    this.#source = source;
    this.#layout = layoutOf(source);
    const starts = this.root.items.map((pair) => (pair.key as Scalar).range?.[0] ?? 0);
    this.#header = source.slice(0, starts[0] ?? source.length);
    this.#sections = new Map(
      this.root.items.map((pair, index) => [keyText(pair), { text: source.slice(starts[index], starts[index + 1]), printed: this.#print(pair) }]),
    );
  }

  toString(): string {
    // A file written as one `{…}` has no lines to keep.
    if (this.root.flow) return this.#printAll();
    let text = this.#header;
    for (const pair of this.root.items) text = this.#append(text, pair);
    return text === this.#header && this.root.items.length === 0 && this.#sections.size === 0 ? this.#source : text;
  }

  #append(text: string, pair: Pair): string {
    const before = this.#sections.get(keyText(pair));
    const printed = this.#print(pair);
    if (before?.printed === printed) return endLine(text) + before.text;
    if (before) {
      const trailing = TRAILING_LINES.exec(before.text)?.[0] ?? "";
      return endLine(text) + withLinesOf(before.text.slice(0, before.text.length - trailing.length), before.printed, printed) + trailing;
    }
    const spaced = text.trim() !== "" && SPACED_KEYS.has(keyText(pair)) && !/\n\s*\n$/.test(text);
    return `${endLine(text)}${spaced ? "\n" : ""}${printed}`;
  }

  #print({ key, value }: Pair): string {
    const bare = new Scalar(textOf(key as YamlNode));
    if (isScalar(key) && key.type) bare.type = key.type;
    const map = new YAMLMap();
    map.items.push(new Pair(bare, value));
    return printMap(map, this.#layout);
  }

  #printAll(): string {
    return printMap(this.root, this.#layout);
  }
}

/** The lines with the blank ones after each, which printing may add or drop. */
function lineGroups(text: string): string[] {
  return text.match(/^.*\S.*(?:\r?\n|$)(?:[ \t]*\r?\n)*/gm) ?? [];
}

/**
 * The section as now printed, but with the file's own lines above and below
 * the change: printing evens out spacing the person may have chosen.
 */
function withLinesOf(source: string, before: string, after: string): string {
  const [theirs, old, now] = [lineGroups(endLine(source)), lineGroups(before), lineGroups(after)];
  if (theirs.length !== old.length) return after;
  const shorter = Math.min(old.length, now.length);
  let top = 0;
  while (top < shorter && old[top] === now[top]) top += 1;
  let bottom = 0;
  while (bottom < shorter - top && old.at(-1 - bottom) === now.at(-1 - bottom)) bottom += 1;
  const mixed = [...theirs.slice(0, top), ...now.slice(top, now.length - bottom), ...theirs.slice(theirs.length - bottom)].join("");
  // Lines indented another way can't be mixed with printed ones.
  return meaning(mixed) === meaning(after) ? mixed : after;
}

function meaning(text: string): string | null {
  const document = parseDocument(text, AS_TEXT);
  return document.errors.length > 0 ? null : JSON.stringify(document.toJS());
}

function printMap(map: YAMLMap, layout: { readonly indent: number; readonly indentSeq: boolean }): string {
  const document = new Document(undefined, AS_TEXT);
  document.contents = map as never;
  return document.toString({ ...layout, lineWidth: 0, singleQuote: true });
}

function layoutOf(source: string) {
  const width = /^( +)[^\s#]/m.exec(source)?.[1]!.length ?? 2;
  return { indent: Math.min(width, 8), indentSeq: !/^( *)[^\s#-][^\n]*:\r?\n\1- /m.test(source) };
}

function endLine(text: string): string {
  return text === "" || text.endsWith("\n") ? text : `${text}\n`;
}

function keyText({ key }: Pair): string {
  return textOf(key as YamlNode) ?? "";
}

/** Puts a copy in place of each `*alias`: editing one place must not change another. */
function expandAliases(document: Document): void {
  visit(document, {
    Alias(_, alias) {
      const target = alias.resolve(document);
      if (!target) throw new Error(`Nothing is named &${alias.source} in this file.`);
      let nested = false;
      visit(target, { Alias: () => void (nested = true) });
      // Aliases of aliases can grow a small file without end.
      if (nested) throw new Error("This file has aliases inside aliases, which oren doesn't read.");
      const copy = target.clone() as Node;
      if (!isAlias(copy)) delete copy.anchor;
      return copy;
    },
  });
}

/** A value's text, or undefined when it isn't a single value. */
export function textOf(node: YamlNode): string | undefined {
  if (!isScalar(node)) return undefined;
  return node.value === null || node.value === undefined ? "" : String(node.value);
}

export function isTrue(node: YamlNode): boolean {
  return ["true", "yes", "on"].includes(textOf(node)?.toLowerCase() ?? "");
}

/** What is at a path of keys. */
export function at(node: YamlNode, ...keys: readonly string[]): YamlNode {
  let current = node;
  for (const key of keys) current = isMap(current) ? (current.get(key, true) as YamlNode) : undefined;
  return current;
}

export function itemsOf(node: YamlNode): readonly YamlNode[] {
  return isSeq(node) ? (node.items as YamlNode[]) : [];
}

export function mapOr(node: YamlNode): YAMLMap {
  return isMap(node) ? (node as unknown as YAMLMap) : new YAMLMap();
}

/** Sets a key, or takes it away. */
export function put(map: YAMLMap, key: string, value: YamlNode): void {
  if (!value) map.delete(key);
  else if (map.has(key)) map.set(key, value);
  else map.items.push(new Pair(new Scalar(key), value));
}

/** Sets a key inside a nested map, which comes and goes with its keys. */
export function putIn(root: YAMLMap, parent: string, key: string, value: YamlNode): void {
  const map = mapOr(at(root, parent));
  put(map, key, value);
  put(root, parent, map.items.length === 0 ? undefined : map);
}

function styled(text: string, type: Scalar.Type, old: YamlNode): Scalar {
  const node = new Scalar(text);
  node.type = type;
  if (isScalar(old) && old.comment) node.comment = old.comment;
  return node;
}

/** Text that reads back as text, quoted the way it was before. */
export function string(text: string, old?: YamlNode): Scalar {
  if (isScalar(old) && textOf(old) === text) return old as Scalar;
  if (text.includes("\n")) return styled(text, Scalar.BLOCK_LITERAL, old);
  // Empty text is quoted because it must be, not by choice.
  const kept = isScalar(old) && textOf(old) !== "" ? old.type : undefined;
  if (kept === Scalar.QUOTE_SINGLE || kept === Scalar.QUOTE_DOUBLE) return styled(text, kept, old);
  return styled(text, text !== text.trim() || LOOKS_TYPED.test(text) ? Scalar.QUOTE_DOUBLE : Scalar.PLAIN, old);
}

/** Bodies, docs and scripts, which read best as a block even on one line. */
export function block(text: string, old?: YamlNode): Scalar {
  if (isScalar(old) && textOf(old) === text) return old as Scalar;
  const wasInline = isScalar(old) && old.type !== Scalar.BLOCK_LITERAL && old.type !== Scalar.BLOCK_FOLDED;
  return text === "" || (wasInline && !text.includes("\n")) ? string(text, wasInline ? old : undefined) : styled(text, Scalar.BLOCK_LITERAL, old);
}

/** A number or a yes/no, written bare. */
export function bare(value: number | boolean, old?: YamlNode): Scalar {
  return isScalar(old) && textOf(old) === String(value) ? (old as Scalar) : styled(String(value), Scalar.PLAIN, old);
}

/** A list with one entry per item; an item that was there before is edited where it stands in the file. */
export function list<T extends { readonly origin?: number }>(old: YamlNode, items: readonly T[], write: (entry: YAMLMap, item: T) => void): YAMLSeq | undefined {
  if (items.length === 0) return undefined;
  const seq = (isSeq(old) ? old : new YAMLSeq()) as YAMLSeq;
  const before = [...seq.items] as YamlNode[];
  const taken = new Set<number>();
  seq.items = items.map((item) => {
    const kept = item.origin === undefined || taken.has(item.origin) ? undefined : before[item.origin];
    if (item.origin !== undefined) taken.add(item.origin);
    const entry = mapOr(kept);
    write(entry, item);
    return entry;
  });
  return seq;
}
