/** A CodeMirror whose text is a prop: what is typed goes out, and what changes elsewhere comes in. */
import { Annotation, type Extension, EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { type RefObject, use, useEffect, useRef } from "react";

import { setVariables } from "./variableMarks";
import { VariablesContext } from "./VariablesContext";

/** Marks text that came in through the prop, which isn't sent back out. */
const fromProp = Annotation.define<boolean>();

interface CodeMirrorInput {
  readonly host: RefObject<HTMLDivElement | null>;
  readonly value: string;
  readonly onChange: ((value: string) => void) | undefined;
  /** Only read once, when the editor is made. */
  readonly extensions: () => Extension;
}

export function useCodeMirror({ host, value, onChange, extensions }: CodeMirrorInput): RefObject<EditorView | null> {
  const viewRef = useRef<EditorView | null>(null);
  const variables = use(VariablesContext);
  // The editor is made once; it reaches the current props through this.
  const current = useRef({ value, onChange, extensions });
  useEffect(() => {
    current.current = { value, onChange, extensions };
  });

  useEffect(() => {
    const { value: doc, extensions: first } = current.current;
    const tellChange = EditorView.updateListener.of(({ docChanged, transactions, state }) => {
      if (docChanged && !transactions.some((transaction) => transaction.annotation(fromProp))) current.current.onChange?.(state.doc.toString());
    });
    const view = new EditorView({ parent: host.current!, state: EditorState.create({ doc, extensions: [first(), tellChange] }) });
    viewRef.current = view;
    return () => view.destroy();
  }, [host]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || view.state.doc.toString() === value) return;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value }, annotations: fromProp.of(true) });
  }, [value]);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: setVariables.of(variables) });
  }, [variables]);
  return viewRef;
}
