/**
 * A code editor's line commands, on the prompt's own nodes: moving a line moves
 * its chips and text as they are, where writing the text back would parse it
 * again and turn a hand-typed `$name` into a chip.
 *
 * Positions are collapsed composer offsets (`offsets.ts`): a chip is one
 * character, and so is the break between two lines.
 */
import {
  $copyNode,
  $createLineBreakNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isLineBreakNode,
  $isRangeSelection,
  $isTextNode,
  type ElementNode,
  type LexicalNode,
} from "lexical";

import {
  $setSelectionRangeAtComposerOffsets,
  getAbsoluteOffsetForPoint,
  getComposerNodeTextLength,
} from "./offsets";

export const INDENT = "  ";

type Line = LexicalNode[];

/** Where a selection starts and where its caret is; the caret may be the earlier one. */
interface Selected {
  readonly anchor: number;
  readonly focus: number;
}

interface PromptLines {
  readonly block: ElementNode;
  readonly lines: Line[];
  readonly selected: Selected;
  /** The first and last line the selection touches. */
  readonly first: number;
  readonly last: number;
}

const lineLength = (line: Line): number =>
  line.reduce((length, node) => length + getComposerNodeTextLength(node), 0);

const lineText = (line: Line): string => line.map((node) => node.getTextContent()).join("");

function lineStart(lines: ReadonlyArray<Line>, index: number): number {
  return lines.slice(0, index).reduce((start, line) => start + lineLength(line) + 1, 0);
}

function lineAt(lines: ReadonlyArray<Line>, offset: number): number {
  let end = -1;
  const index = lines.findIndex((line) => (end += lineLength(line) + 1) >= offset);
  return index === -1 ? lines.length - 1 : index;
}

function splitLines(block: ElementNode): Line[] {
  const lines: Line[] = [[]];
  for (const node of block.getChildren()) {
    if ($isLineBreakNode(node)) lines.push([]);
    else lines.at(-1)!.push(node);
  }
  return lines;
}

function $selectedOffsets(): Selected | null {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return null;
  const { anchor, focus } = selection;
  return {
    anchor: getAbsoluteOffsetForPoint(anchor.getNode(), anchor.offset),
    focus: getAbsoluteOffsetForPoint(focus.getNode(), focus.offset),
  };
}

/** The prompt is one paragraph with line breaks in it; null when it, or the caret, is not there. */
function $readLines(): PromptLines | null {
  const block = $getRoot().getFirstChild();
  const selected = $selectedOffsets();
  if (!$isElementNode(block) || !selected) return null;
  const lines = splitLines(block);
  const start = Math.min(selected.anchor, selected.focus);
  const end = Math.max(selected.anchor, selected.focus);
  const first = lineAt(lines, start);
  const last = lineAt(lines, end);
  // A selection that ends before a line's first character doesn't reach into it.
  const reachesLast = last === first || end > lineStart(lines, last);
  return { block, lines, selected, first, last: reachesLast ? last : last - 1 };
}

function $writeLines(block: ElementNode, lines: ReadonlyArray<Line>, selected: Selected): void {
  const nodes = lines.flatMap((line, index) => (index === 0 ? line : [$createLineBreakNode(), ...line]));
  block.splice(0, block.getChildrenSize(), nodes);
  $setSelectionRangeAtComposerOffsets(selected.anchor, selected.focus);
}

const shifted = (selected: Selected, by: number): Selected => ({
  anchor: selected.anchor + by,
  focus: selected.focus + by,
});

/** ⌥↑ / ⌥↓ */
export function $moveLines(direction: "up" | "down"): void {
  const prompt = $readLines();
  if (!prompt) return;
  const { block, lines, selected, first, last } = prompt;
  const neighbour = direction === "up" ? first - 1 : last + 1;
  const passed = lines[neighbour];
  if (!passed) return;
  const moving = lines.slice(first, last + 1);
  const swapped = direction === "up" ? [...moving, passed] : [passed, ...moving];
  const step = lineLength(passed) + 1;
  $writeLines(
    block,
    lines.toSpliced(Math.min(first, neighbour), swapped.length, ...swapped),
    shifted(selected, direction === "up" ? -step : step),
  );
}

/** ⇧⌥↑ / ⇧⌥↓: the caret stays with the copy on the side the arrow points to. */
export function $copyLines(direction: "up" | "down"): void {
  const prompt = $readLines();
  if (!prompt) return;
  const { block, lines, selected, first, last } = prompt;
  const copies = lines.slice(first, last + 1).map((line) => line.map((node) => $copyNode(node)));
  const copiedLength = copies.reduce((length, line) => length + lineLength(line) + 1, 0);
  $writeLines(
    block,
    lines.toSpliced(last + 1, 0, ...copies),
    direction === "up" ? selected : shifted(selected, copiedLength),
  );
}

/** ⇧⌘K: the caret keeps its column on the line that takes the place. */
export function $deleteLines(): void {
  const prompt = $readLines();
  if (!prompt) return;
  const { block, lines, selected, first, last } = prompt;
  const column = selected.focus - lineStart(lines, lineAt(lines, selected.focus));
  const kept = lines.toSpliced(first, last - first + 1);
  if (kept.length === 0) kept.push([]);
  const landing = Math.min(first, kept.length - 1);
  const caret = lineStart(kept, landing) + Math.min(column, lineLength(kept[landing]!));
  $writeLines(block, kept, { anchor: caret, focus: caret });
}

/** ⌘L: the whole line and its break; again takes the next line too. */
export function $selectLines(): void {
  const prompt = $readLines();
  if (!prompt) return;
  const { lines, selected, first } = prompt;
  const last = lineAt(lines, Math.max(selected.anchor, selected.focus));
  $setSelectionRangeAtComposerOffsets(lineStart(lines, first), lineStart(lines, last + 1));
}

/** ⇧⌘↵: a new line above, indented like this one. */
export function $insertLineAbove(): void {
  const prompt = $readLines();
  if (!prompt) return;
  const { block, lines, first } = prompt;
  const indent = indentOf(lines[first]!);
  const caret = lineStart(lines, first) + indent.length;
  $writeLines(block, lines.toSpliced(first, 0, indent ? [$createTextNode(indent)] : []), {
    anchor: caret,
    focus: caret,
  });
}

const indentOf = (line: Line): string => /^[ \t]*/.exec(lineText(line))![0];

/** The indent a new line made at the caret starts with. */
export function $indentForNewLine(): string {
  const prompt = $readLines();
  if (!prompt) return "";
  const { lines, selected, first } = prompt;
  const column = Math.min(selected.anchor, selected.focus) - lineStart(lines, first);
  return indentOf(lines[first]!).slice(0, column);
}

/** The line with its indent changed, and by how many characters. */
function $reindented(line: Line, direction: "in" | "out"): { line: Line; change: number } {
  if (direction === "in") {
    return line.length === 0
      ? { line, change: 0 }
      : { line: [$createTextNode(INDENT), ...line], change: INDENT.length };
  }
  const [head, ...rest] = line;
  const removed = /^(?:\t| {1,2})/.exec(lineText(line))?.[0].length ?? 0;
  if (removed === 0 || !$isTextNode(head)) return { line, change: 0 };
  const kept = head.getTextContent().slice(removed);
  return { line: kept ? [head.setTextContent(kept), ...rest] : rest, change: -removed };
}

/** ⌘] / ⌘[, and Tab / ⇧Tab: indents every line the selection touches. */
export function $indentLines(direction: "in" | "out"): void {
  const prompt = $readLines();
  if (!prompt) return;
  const { block, lines, selected, first, last } = prompt;
  const changes = new Map<number, number>();
  const next = lines.map((line, index) => {
    if (index < first || index > last) return line;
    const { line: indented, change } = $reindented(line, direction);
    changes.set(index, change);
    return indented;
  });
  const starts = lines.map((_, index) => lineStart(lines, index));
  /** Moves with its text; an indent taken from behind it stops at the line's start. */
  const moved = (offset: number): number => {
    const index = starts.findLastIndex((start) => start <= offset);
    const before = [...changes].reduce((sum, [line, change]) => (line < index ? sum + change : sum), 0);
    return Math.max(starts[index]! + before, offset + before + (changes.get(index) ?? 0));
  };
  $writeLines(block, next, { anchor: moved(selected.anchor), focus: moved(selected.focus) });
}

/** ⌃J: brings the next line up onto this one, with one space between them. */
export function $joinLines(): void {
  const prompt = $readLines();
  if (!prompt) return;
  const { block, lines, first, last } = prompt;
  const end = Math.max(last, first + 1);
  if (end >= lines.length) return;
  const joined = lines.slice(first + 1, end + 1).reduce<Line>((line, next) => {
    const [head, ...rest] = next;
    const trimmed = $isTextNode(head) ? [$createTextNode(head.getTextContent().trimStart()), ...rest] : next;
    return lineText(line) && lineText(trimmed) ? [...line, $createTextNode(" "), ...trimmed] : [...line, ...trimmed];
  }, lines[first]!);
  const caret = lineStart(lines, first) + lineLength(lines[first]!);
  $writeLines(block, lines.toSpliced(first, end - first + 1, joined), { anchor: caret, focus: caret });
}

/** ⌘↑ / ⌘↓: to the prompt's start or end, extending the selection when asked. */
export function $moveToEdge(edge: "start" | "end", extend: boolean): void {
  const selected = $selectedOffsets();
  const target = edge === "start" ? 0 : Number.MAX_SAFE_INTEGER;
  $setSelectionRangeAtComposerOffsets(extend && selected ? selected.anchor : target, target);
}

/** The caret's line as text, its break included; null while something is selected. */
export function $caretLineText(): string | null {
  const prompt = $readLines();
  if (!prompt || prompt.selected.anchor !== prompt.selected.focus) return null;
  return `${lineText(prompt.lines[prompt.first]!)}\n`;
}

export function $moveToLineStart(): void {
  const prompt = $readLines();
  if (!prompt) return;
  const start = lineStart(prompt.lines, prompt.first);
  $setSelectionRangeAtComposerOffsets(start, start);
}

/** Whether the selection runs over more than one line, so Tab indents instead of typing. */
export function $selectsSeveralLines(): boolean {
  const prompt = $readLines();
  return prompt !== null && prompt.last > prompt.first;
}
