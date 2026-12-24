/** The editor for bodies, scripts and docs, and the reader for a response's text. */
import { closeBrackets, closeBracketsKeymap, completionKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { bracketMatching } from "@codemirror/language";
import { highlightSelectionMatches, search, searchKeymap } from "@codemirror/search";
import { EditorState } from "@codemirror/state";
import { drawSelection, EditorView, keymap, lineNumbers, placeholder as placeholderText } from "@codemirror/view";
import { useRef } from "react";

import { cn } from "~/lib/utils";

import { editorTheme } from "../../workbench/editorTheme";
import { type EditorLanguage, languageExtension } from "./languages";
import { useCodeMirror } from "./useCodeMirror";
import { variableMarks } from "./variableMarks";

const writing = () => [history(), closeBrackets(), keymap.of([...closeBracketsKeymap, ...completionKeymap, ...historyKeymap, indentWithTab])];
const reading = [EditorState.readOnly.of(true)];

export function CodeEditor({
  label,
  value,
  language,
  placeholder = "",
  className,
  onChange,
}: {
  label: string;
  value: string;
  /** Read once: give the editor another `key` for another language. */
  language: EditorLanguage;
  placeholder?: string;
  className?: string;
  /** Without it the text can only be read. */
  onChange?: (value: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  useCodeMirror({
    host,
    value,
    onChange,
    extensions: () => [
      lineNumbers(),
      drawSelection(),
      bracketMatching(),
      highlightSelectionMatches(),
      search({ top: true }),
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({ "aria-label": label }),
      placeholderText(placeholder),
      onChange ? [writing(), variableMarks] : reading,
      languageExtension(language),
      keymap.of([...searchKeymap, ...defaultKeymap]),
      editorTheme,
    ],
  });
  return <div ref={host} className={cn("min-h-0 flex-1 overflow-hidden", className)} />;
}
