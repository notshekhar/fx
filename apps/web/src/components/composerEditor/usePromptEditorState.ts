import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { createEmptyHistoryState, type HistoryState } from "@lexical/react/LexicalHistoryPlugin";
import { type ServerProviderSkill } from "@loop/contracts";
import { type EditorState, type LexicalEditor, SKIP_SCROLL_INTO_VIEW_TAG } from "lexical";
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";

import {
  clampCollapsedComposerCursor,
  expandCollapsedComposerCursor,
} from "~/composer-logic";
import {
  $isInlineTokenBeside,
  $readPromptSnapshot,
  $setSelectionAtComposerOffset,
  type PromptSnapshot,
} from "./offsets";
import { $setComposerEditorPrompt } from "./promptContent";
import { skillMetadataByName, skillSignature } from "./skillNode";

export interface ComposerPromptEditorHandle {
  focus: () => void;
  focusAt: (cursor: number) => void;
  focusAtEnd: () => void;
  readSnapshot: () => PromptSnapshot;
}

export type ComposerPromptChangeHandler = (
  nextValue: string,
  nextCursor: number,
  expandedCursor: number,
  cursorAdjacentToMention: boolean,
) => void;

interface PromptEditorStateInput {
  value: string;
  cursor: number;
  historyKey: string;
  skills: ReadonlyArray<ServerProviderSkill>;
  disabled: boolean;
  onChange: ComposerPromptChangeHandler;
  editorRef: React.RefObject<ComposerPromptEditorHandle | null>;
}

/** Keeps the editor and the draft it edits the same, whichever of the two changes. */
export function usePromptEditorState({
  value,
  cursor,
  historyKey,
  skills,
  disabled,
  onChange,
  editorRef,
}: PromptEditorStateInput) {
  const [editor] = useLexicalComposerContext();
  const [history] = useState(createEmptyHistoryState);
  const onChangeRef = useRef(onChange);
  const snapshotRef = useRef<PromptSnapshot>(null as never);
  snapshotRef.current ??= snapshotAt(value, cursor);
  const isApplyingControlledUpdateRef = useRef(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    editor.setEditable(!disabled);
  }, [disabled, editor]);

  useApplyDraft({
    editor,
    history,
    value,
    cursor,
    historyKey,
    skills,
    snapshotRef,
    isApplyingControlledUpdateRef,
  });

  const readSnapshot = useCallback((): PromptSnapshot => {
    snapshotRef.current = editor
      .getEditorState()
      .read(() => $readPromptSnapshot(snapshotRef.current));
    return snapshotRef.current;
  }, [editor]);

  const focusAt = useCallback(
    (nextCursor: number) => {
      const rootElement = editor.getRootElement();
      if (!rootElement) return;
      rootElement.focus({ preventScroll: true });
      editor.update(() => {
        $setSelectionAtComposerOffset(nextCursor);
        snapshotRef.current = $readPromptSnapshot(snapshotRef.current);
      });
      const { value: text, cursor: placed, expandedCursor } = snapshotRef.current;
      onChangeRef.current(text, placed, expandedCursor, false);
    },
    [editor],
  );

  useImperativeHandle(
    editorRef,
    () => ({
      focus: () => focusAt(snapshotRef.current.cursor),
      focusAt,
      // Past the end is the end: the editor bounds it by what it holds.
      focusAtEnd: () => focusAt(snapshotRef.current.value.length),
      readSnapshot,
    }),
    [focusAt, readSnapshot],
  );

  const handleEditorChange = useCallback((editorState: EditorState) => {
    editorState.read(() => {
      const previous = snapshotRef.current;
      const next = $readPromptSnapshot(previous);
      if (
        previous.value === next.value &&
        previous.cursor === next.cursor &&
        previous.expandedCursor === next.expandedCursor
      ) {
        return;
      }
      if (isApplyingControlledUpdateRef.current) return;
      snapshotRef.current = next;
      onChangeRef.current(
        next.value,
        next.cursor,
        next.expandedCursor,
        $isInlineTokenBeside(next.cursor, "left") || $isInlineTokenBeside(next.cursor, "right"),
      );
    });
  }, []);

  return { history, handleEditorChange };
}

/** Writes a draft changed from outside into the editor: a menu pick, a cleared send, another thread. */
function useApplyDraft({
  editor,
  history,
  value,
  cursor,
  historyKey,
  skills,
  snapshotRef,
  isApplyingControlledUpdateRef,
}: Pick<PromptEditorStateInput, "value" | "cursor" | "historyKey" | "skills"> & {
  editor: LexicalEditor;
  history: HistoryState;
  snapshotRef: React.RefObject<PromptSnapshot>;
  isApplyingControlledUpdateRef: React.RefObject<boolean>;
}): void {
  const skillsSignature = skillSignature(skills);
  const skillsSignatureRef = useRef(skillsSignature);
  const historyKeyRef = useRef(historyKey);
  const skillMetadataRef = useRef(skillMetadataByName(skills));

  useLayoutEffect(() => {
    skillMetadataRef.current = skillMetadataByName(skills);
  }, [skills]);

  useLayoutEffect(() => {
    const previous = snapshotRef.current;
    const ownerChanged = historyKeyRef.current !== historyKey;
    const rewrite = previous.value !== value || skillsSignatureRef.current !== skillsSignature;
    historyKeyRef.current = historyKey;
    skillsSignatureRef.current = skillsSignature;
    const startHistoryHere = () => startHistory(editor, history);
    if (!rewrite && previous.cursor === cursor) {
      if (ownerChanged) startHistoryHere();
      return;
    }

    // The same text needs no parsing: the cursor came from the editor itself.
    const next = rewrite ? snapshotAt(value, cursor) : { ...previous, cursor };
    snapshotRef.current = next;
    const rootElement = editor.getRootElement();
    const isFocused = Boolean(rootElement && document.activeElement === rootElement);
    if (!rewrite && !isFocused) {
      if (ownerChanged) startHistoryHere();
      return;
    }

    isApplyingControlledUpdateRef.current = true;
    editor.update(
      () => {
        if (rewrite) $setComposerEditorPrompt(value, skillMetadataRef.current);
        $setSelectionAtComposerOffset(next.cursor);
        snapshotRef.current = $readPromptSnapshot(next);
      },
      {
        // A value set from outside (the input cleared after a send, a restored
        // draft) is not the person typing, so it must not scroll the chat down
        // to the input: someone reading further up stays where they are.
        tag: SKIP_SCROLL_INTO_VIEW_TAG,
        ...(ownerChanged ? { onUpdate: startHistoryHere } : {}),
      },
    );
    queueMicrotask(() => {
      isApplyingControlledUpdateRef.current = false;
    });
  }, [
    cursor,
    editor,
    history,
    historyKey,
    isApplyingControlledUpdateRef,
    skillsSignature,
    snapshotRef,
    value,
  ]);
}

function snapshotAt(value: string, cursor: number): PromptSnapshot {
  const bounded = clampCollapsedComposerCursor(value, cursor);
  return { value, cursor: bounded, expandedCursor: expandCollapsedComposerCursor(value, bounded) };
}

/** Undo starts from what the editor shows now. */
function startHistory(editor: LexicalEditor, history: HistoryState): void {
  history.undoStack = [];
  history.redoStack = [];
  history.current = { editor, editorState: editor.getEditorState() };
}
