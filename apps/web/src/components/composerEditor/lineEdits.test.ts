import { beforeEach, describe, expect, it } from "vitest";
import { $getRoot, $getSelection, $isElementNode, $isRangeSelection, createEditor, type LexicalEditor } from "lexical";

import { ComposerContextNode } from "../composerContextNode";
import { ComposerImageNode } from "./imageNode";
import {
  $copyLines,
  $deleteLines,
  $indentLines,
  $insertLineAbove,
  $joinLines,
  $moveLines,
  $moveToEdge,
  $selectLines,
} from "./lineEdits";
import { ComposerMentionNode } from "./mentionNode";
import { $setSelectionRangeAtComposerOffsets, getAbsoluteOffsetForPoint, isComposerInlineTokenNode } from "./offsets";
import { $setComposerEditorPrompt } from "./promptContent";
import { ComposerSkillNode } from "./skillNode";

let editor: LexicalEditor;

beforeEach(() => {
  editor = createEditor({
    nodes: [ComposerMentionNode, ComposerSkillNode, ComposerImageNode, ComposerContextNode],
    onError: (error) => {
      throw error;
    },
  });
});

/** Runs an edit on a prompt with its selection drawn in: `[` the anchor, `|` the caret. */
function edit(drawn: string, run: () => void): string {
  const text = drawn.replace(/[[|]/g, "");
  const caret = drawn.replace("[", "").indexOf("|");
  const anchor = drawn.includes("[") ? drawn.replace("|", "").indexOf("[") : caret;
  editor.update(
    () => {
      $setComposerEditorPrompt(text, new Map());
      $setSelectionRangeAtComposerOffsets(anchor, caret);
      run();
    },
    { discrete: true },
  );
  return drawnPrompt();
}

function drawnPrompt(): string {
  return editor.getEditorState().read(() => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection)) throw new Error("no selection");
    const at = (point: typeof selection.anchor) => getAbsoluteOffsetForPoint(point.getNode(), point.offset);
    const text = $getRoot().getTextContent();
    const caret = at(selection.focus);
    const anchor = at(selection.anchor);
    const withCaret = `${text.slice(0, caret)}|${text.slice(caret)}`;
    if (anchor === caret) return withCaret;
    const shift = anchor > caret ? 1 : 0;
    return `${withCaret.slice(0, anchor + shift)}[${withCaret.slice(anchor + shift)}`;
  });
}

describe("line commands", () => {
  it("move the caret's line past its neighbour, and stop at the ends", () => {
    expect(edit("one\ntw|o\nthree", () => $moveLines("up"))).toBe("tw|o\none\nthree");
    expect(edit("one\ntw|o\nthree", () => $moveLines("down"))).toBe("one\nthree\ntw|o");
    expect(edit("on|e\ntwo", () => $moveLines("up"))).toBe("on|e\ntwo");
    expect(edit("one\ntw|o", () => $moveLines("down"))).toBe("one\ntw|o");
  });

  it("move every selected line, whichever way it was selected", () => {
    expect(edit("a\n[b\nc|\nd", () => $moveLines("up"))).toBe("[b\nc|\na\nd");
    expect(edit("a\n|b\nc[\nd", () => $moveLines("down"))).toBe("a\nd\n|b\nc[");
  });

  it("leave out a line the selection only reaches the start of", () => {
    expect(edit("[a\n|b\nc", () => $deleteLines())).toBe("|b\nc");
  });

  it("move empty lines", () => {
    expect(edit("a\n|\nb", () => $moveLines("up"))).toBe("|\na\nb");
  });

  it("copy a line above or below", () => {
    expect(edit("on|e\ntwo", () => $copyLines("down"))).toBe("one\non|e\ntwo");
    expect(edit("on|e\ntwo", () => $copyLines("up"))).toBe("on|e\none\ntwo");
  });

  it("delete a line and keep the column where the next one allows it", () => {
    expect(edit("one\nlong|er\nab", () => $deleteLines())).toBe("one\nab|");
    expect(edit("one\ntw|o", () => $deleteLines())).toBe("on|e");
    expect(edit("on|e", () => $deleteLines())).toBe("|");
  });

  it("indent and outdent the lines, taking the selection along", () => {
    expect(edit("[a\n\nb|", () => $indentLines("in"))).toBe("  [a\n\n  b|");
    expect(edit("  [a\n\n  b|", () => $indentLines("out"))).toBe("[a\n\nb|");
    expect(edit(" | a", () => $indentLines("out"))).toBe("|a");
  });

  it("select the line, then the next one too", () => {
    expect(edit("o|ne\ntwo\nthree", () => $selectLines())).toBe("[one\n|two\nthree");
    expect(edit("[one\n|two\nthree", () => $selectLines())).toBe("[one\ntwo\n|three");
  });

  it("open a line above with the same indent", () => {
    expect(edit("a\n  b|", () => $insertLineAbove())).toBe("a\n  |\n  b");
  });

  it("join the next line onto this one", () => {
    expect(edit("o|ne\n   two", () => $joinLines())).toBe("one| two");
    expect(edit("one\ntw|o", () => $joinLines())).toBe("one\ntw|o");
  });

  it("go to the start and the end, or select up to them", () => {
    expect(edit("one\nt|wo\nthree", () => $moveToEdge("start", false))).toBe("|one\ntwo\nthree");
    expect(edit("one\nt|wo\nthree", () => $moveToEdge("end", false))).toBe("one\ntwo\nthree|");
    expect(edit("one\nt|wo", () => $moveToEdge("start", true))).toBe("|one\nt[wo");
  });
});

describe("a line with chips", () => {
  const chipCount = () =>
    editor.getEditorState().read(() => {
      const block = $getRoot().getFirstChild();
      return $isElementNode(block) ? block.getChildren().filter(isComposerInlineTokenNode).length : 0;
    });

  const withMention = (run: () => void) =>
    editor.update(
      () => {
        $setComposerEditorPrompt("first\nsee [a.ts](src/a.ts) now", new Map());
        $setSelectionRangeAtComposerOffsets(8, 8);
        run();
      },
      { discrete: true },
    );
  const text = () => editor.getEditorState().read(() => $getRoot().getTextContent());

  it("moves and copies them as chips", () => {
    withMention(() => $moveLines("up"));
    expect(text()).toBe("see [a.ts](src/a.ts) now\nfirst");
    expect(chipCount()).toBe(1);
    withMention(() => $copyLines("down"));
    expect(text()).toBe("first\nsee [a.ts](src/a.ts) now\nsee [a.ts](src/a.ts) now");
    expect(chipCount()).toBe(2);
  });
});
