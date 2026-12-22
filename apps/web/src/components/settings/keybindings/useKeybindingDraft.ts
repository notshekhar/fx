import { type KeyboardEvent, useReducer } from "react";
import type { KeybindingWhenNode } from "@loop/contracts";
import {
  keybindingFromKeyboardEvent,
  type KeybindingRow,
  whenAstToExpression,
} from "../KeybindingsSettings.logic";

/** A binding being edited: its keys, its when clause, and whether keys are being recorded. */
type KeybindingRowDraftState = {
  keyDraft: string;
  whenDraft: KeybindingWhenNode | undefined;
  isRecording: boolean;
  isWhenDraftValid: boolean;
};

function createKeybindingRowDraft(row: KeybindingRow | null): KeybindingRowDraftState {
  return {
    keyDraft: row?.key ?? "",
    whenDraft: row?.binding.whenAst,
    isRecording: false,
    isWhenDraftValid: true,
  };
}

function keybindingRowDraftReducer(
  state: KeybindingRowDraftState,
  patch: Partial<KeybindingRowDraftState>,
): KeybindingRowDraftState {
  return { ...state, ...patch };
}

/** `row` is the binding being changed, or null for one that does not exist yet. */
export function useKeybindingDraft(row: KeybindingRow | null) {
  const [draft, setDraft] = useReducer(keybindingRowDraftReducer, row, createKeybindingRowDraft);
  const { keyDraft, whenDraft, isRecording, isWhenDraftValid } = draft;
  const whenDraftExpression = whenAstToExpression(whenDraft);

  const captureKeybinding = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Tab") return;
    event.preventDefault();
    if (event.key === "Escape") {
      setDraft({ keyDraft: row?.key ?? "", isRecording: false });
      return;
    }
    const next = keybindingFromKeyboardEvent(event.nativeEvent, navigator.platform);
    if (!next) return;
    setDraft({ keyDraft: next, isRecording: false });
  };

  return {
    keyDraft,
    whenDraft,
    whenDraftExpression,
    isRecording,
    isWhenDraftValid,
    setDraft,
    captureKeybinding,
  };
}

export type KeybindingDraft = ReturnType<typeof useKeybindingDraft>;
