/** One line of text that may hold `{{variables}}`: URLs, header values, tokens. */
import { closeBrackets, closeBracketsKeymap, completionKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import { EditorView, keymap, placeholder as placeholderText } from "@codemirror/view";
import { useEffect, useRef, useState } from "react";

import { cn } from "~/lib/utils";

import { editorTheme } from "../../workbench/editorTheme";
import { useCodeMirror } from "./useCodeMirror";
import { variableMarks } from "./variableMarks";

const oneLine = EditorState.transactionFilter.of((transaction) =>
  transaction.docChanged && transaction.newDoc.lines > 1
    ? [transaction, { changes: { from: 0, to: transaction.newDoc.length, insert: transaction.newDoc.toString().replace(/\s*\n\s*/g, " ") }, sequential: true }]
    : transaction,
);

const fieldTheme = EditorView.theme({
  "&": { fontSize: "12px" },
  ".cm-scroller": { overflowX: "auto", scrollbarWidth: "none", lineHeight: "20px" },
  ".cm-content": { padding: "0" },
  ".cm-line": { padding: "0" },
});

const NO_HIGHLIGHT: Extension = [];

export function CodeField({
  label,
  value,
  placeholder = "",
  className,
  onChange,
  onPasteText,
  onEnter,
  highlight = NO_HIGHLIGHT,
  focusOnMount = false,
}: {
  label: string;
  value: string;
  placeholder?: string;
  className?: string;
  onChange: (value: string) => void;
  /** Returns true to take pasted text instead of the field. */
  onPasteText?: (text: string) => boolean;
  onEnter?: () => void;
  /** Colours for what it holds. Another one takes its place, so keep it while it is the same. */
  highlight?: Extension;
  focusOnMount?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [colours] = useState(() => new Compartment());
  const handlers = useRef({ onPasteText, onEnter });
  useEffect(() => {
    handlers.current = { onPasteText, onEnter };
  });
  const view = useCodeMirror({
    host,
    value,
    onChange,
    extensions: () => [
      oneLine,
      history(),
      closeBrackets(),
      variableMarks,
      colours.of(highlight),
      EditorView.contentAttributes.of({ "aria-label": label }),
      placeholderText(placeholder),
      EditorView.domEventHandlers({ paste: (event) => handlers.current.onPasteText?.(event.clipboardData?.getData("text/plain") ?? "") ?? false }),
      keymap.of([...closeBracketsKeymap, ...completionKeymap, ...historyKeymap, { key: "Enter", run: () => (handlers.current.onEnter?.(), true) }, ...defaultKeymap]),
      // First, as the earlier theme wins.
      fieldTheme,
      editorTheme,
    ],
  });
  useEffect(() => {
    view.current?.dispatch({ effects: colours.reconfigure(highlight) });
  }, [view, colours, highlight]);
  useEffect(() => {
    if (focusOnMount) view.current?.focus();
  }, [focusOnMount, view]);
  return <div ref={host} className={cn("min-w-0 flex-1 overflow-hidden", className)} />;
}
