import { useRef, useState } from "react";
import {
  collapseExpandedComposerCursor,
  type ComposerTrigger,
  detectComposerTrigger,
} from "../../../composer-logic";
import type { ComposerPromptEditorHandle } from "../../ComposerPromptEditor";

/** Where the caret is, which menu it has triggered, and which row of that menu is lit. */
export function useComposerInputState(prompt: string) {
  const [composerCursor, setComposerCursor] = useState(() =>
    collapseExpandedComposerCursor(prompt, prompt.length),
  );
  const [composerTrigger, setComposerTrigger] = useState<ComposerTrigger | null>(() =>
    detectComposerTrigger(prompt, prompt.length),
  );
  const [composerHighlightedItemId, setComposerHighlightedItemId] = useState<string | null>(null);
  const [composerHighlightedSearchKey, setComposerHighlightedSearchKey] = useState<string | null>(
    null,
  );
  const composerEditorRef = useRef<ComposerPromptEditorHandle>(null);

  return {
    composerCursor,
    setComposerCursor,
    composerTrigger,
    setComposerTrigger,
    composerHighlightedItemId,
    setComposerHighlightedItemId,
    composerHighlightedSearchKey,
    setComposerHighlightedSearchKey,
    composerEditorRef,
  };
}

export type ComposerInputState = ReturnType<typeof useComposerInputState>;
