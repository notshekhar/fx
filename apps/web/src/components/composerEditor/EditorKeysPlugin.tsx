/**
 * The keys a code editor has (VS Code's and Zed's), for the prompt. Sending,
 * the menus and Escape stay with CommandKeyPlugin, which sees Tab and Enter first.
 */
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $getRoot,
  $getSelection,
  $isRangeSelection,
  COMMAND_PRIORITY_CRITICAL,
  COMMAND_PRIORITY_HIGH,
  COMMAND_PRIORITY_NORMAL,
  COPY_COMMAND,
  CUT_COMMAND,
  HISTORY_PUSH_TAG,
  $addUpdateTag,
  KEY_DOWN_COMMAND,
  KEY_ENTER_COMMAND,
  KEY_TAB_COMMAND,
  type LexicalEditor,
  mergeRegister,
  PASTE_COMMAND,
} from "lexical";
import { useEffect } from "react";

import { isMacPlatform } from "~/lib/utils";
import {
  $caretLineText,
  $copyLines,
  $deleteLines,
  $indentForNewLine,
  $indentLines,
  $insertLineAbove,
  $joinLines,
  $moveLines,
  $moveToEdge,
  $moveToLineStart,
  $selectLines,
  $selectsSeveralLines,
  INDENT,
} from "./lineEdits";

/** Written `ctrl+alt+shift+mod+key`; `mod` is ⌘ on a Mac and Ctrl elsewhere. */
const MOVES: Readonly<Record<string, () => void>> = {
  "mod+arrowup": () => $moveToEdge("start", false),
  "mod+arrowdown": () => $moveToEdge("end", false),
  "shift+mod+arrowup": () => $moveToEdge("start", true),
  "shift+mod+arrowdown": () => $moveToEdge("end", true),
  "mod+l": $selectLines,
};

const EDITS: Readonly<Record<string, () => void>> = {
  "alt+arrowup": () => $moveLines("up"),
  "alt+arrowdown": () => $moveLines("down"),
  "alt+shift+arrowup": () => $copyLines("up"),
  "alt+shift+arrowdown": () => $copyLines("down"),
  "shift+mod+k": $deleteLines,
  "mod+]": () => $indentLines("in"),
  "mod+[": () => $indentLines("out"),
  // Off a Mac, Ctrl+J is `mod+j`: the terminal.
  "ctrl+j": $joinLines,
};

type KeyChord = Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">;

function chordOf(event: KeyChord, mac: boolean): string {
  const mod = mac ? event.metaKey : event.ctrlKey;
  const ctrl = mac && event.ctrlKey;
  return [ctrl && "ctrl", event.altKey && "alt", event.shiftKey && "shift", mod && "mod", event.key.toLowerCase()]
    .filter(Boolean)
    .join("+");
}

/** Each edit is one ⌘Z of its own, not merged into the typing before it. */
function $runEdit(edit: () => void): void {
  $addUpdateTag(HISTORY_PUSH_TAG);
  edit();
}

function $insertText(text: string): void {
  const selection = $getSelection();
  if ($isRangeSelection(selection)) selection.insertText(text);
}

function $handleKeyDown(event: KeyboardEvent): boolean {
  if (event.isComposing) return false;
  const chord = chordOf(event, isMacPlatform(navigator.platform));
  const move = MOVES[chord];
  const edit = EDITS[chord];
  if (move) move();
  else if (edit) $runEdit(edit);
  else return false;
  event.preventDefault();
  event.stopPropagation();
  return true;
}

/** In an empty input Tab still moves the focus on, so the keyboard is never stuck here. */
function $handleTab(event: KeyboardEvent): boolean {
  if (event.altKey || event.ctrlKey || event.metaKey || $getRoot().getTextContent() === "") return false;
  $runEdit(() => {
    if (event.shiftKey) $indentLines("out");
    else if ($selectsSeveralLines()) $indentLines("in");
    else $insertText(INDENT);
  });
  event.preventDefault();
  return true;
}

function $handleEnter(event: KeyboardEvent | null): boolean {
  const mac = isMacPlatform(navigator.platform);
  if (event && event.shiftKey && (mac ? event.metaKey : event.ctrlKey)) {
    $runEdit($insertLineAbove);
  } else {
    const indent = $indentForNewLine();
    const selection = $getSelection();
    if (!indent || !$isRangeSelection(selection)) return false;
    selection.insertLineBreak();
    $insertText(indent);
  }
  event?.preventDefault();
  return true;
}

/** ⌘C, ⌘X and ⌘V of a whole line, when nothing is selected. */
function registerLineClipboard(editor: LexicalEditor): () => void {
  /** The line last copied whole: pasted back, it goes in above the caret's line. */
  let copiedLine: string | null = null;

  const $copyLine = (event: unknown): boolean => {
    const clipboard = (event as ClipboardEvent | null)?.clipboardData;
    const line = $caretLineText();
    copiedLine = null;
    if (!clipboard || line === null || line === "\n") return false;
    (event as ClipboardEvent).preventDefault();
    clipboard.setData("text/plain", line);
    copiedLine = line;
    return true;
  };

  return mergeRegister(
    editor.registerCommand(COPY_COMMAND, $copyLine, COMMAND_PRIORITY_NORMAL),
    editor.registerCommand(
      CUT_COMMAND,
      (event) => {
        if (!$copyLine(event)) return false;
        $runEdit($deleteLines);
        return true;
      },
      COMMAND_PRIORITY_NORMAL,
    ),
    editor.registerCommand(
      PASTE_COMMAND,
      (event) => {
        const text = (event as ClipboardEvent).clipboardData?.getData("text/plain");
        if (copiedLine !== null && text === copiedLine && $caretLineText() !== null) $moveToLineStart();
        // The paste itself is the editor's own.
        return false;
      },
      COMMAND_PRIORITY_CRITICAL,
    ),
  );
}

export function registerEditorKeys(editor: LexicalEditor): () => void {
  return mergeRegister(
    editor.registerCommand(KEY_DOWN_COMMAND, $handleKeyDown, COMMAND_PRIORITY_HIGH),
    editor.registerCommand(KEY_TAB_COMMAND, $handleTab, COMMAND_PRIORITY_NORMAL),
    editor.registerCommand(KEY_ENTER_COMMAND, $handleEnter, COMMAND_PRIORITY_NORMAL),
    registerLineClipboard(editor),
  );
}

export function ComposerEditorKeysPlugin() {
  const [editor] = useLexicalComposerContext();
  useEffect(() => registerEditorKeys(editor), [editor]);
  return null;
}
